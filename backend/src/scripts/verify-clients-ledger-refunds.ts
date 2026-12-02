process.env.NODE_ENV = 'test';

import { createServer } from 'http';
import bcrypt from 'bcryptjs';
import { query, pool, round2 } from '../db/index.js';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

async function req(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: any
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function ensureStaffUsers(): Promise<{ adminEmail: string; accountantEmail: string; password: string }> {
  const password = 'StrongPassword2026!';
  const hash = await bcrypt.hash(password, 10);

  const rolesRes = await query('SELECT id, name FROM roles');
  const roleMap: Record<string, number> = {};
  for (const r of rolesRes.rows) roleMap[r.name] = r.id;

  const adminEmail = 'verify_admin@store.local';
  const accountantEmail = 'verify_accountant@store.local';

  for (const [email, roleName, fullName] of [
    [adminEmail, 'ADMIN', 'Verify Admin'],
    [accountantEmail, 'ACCOUNTANT', 'Verify Accountant'],
  ] as const) {
    await query(
      `INSERT INTO users (email, password_hash, full_name, phone, role_id, email_verified, must_change_password, active)
       VALUES ($1, $2, $3, '+213550000099', $4, true, false, true)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, active = true`,
      [email, hash, fullName, roleMap[roleName]]
    );
  }

  return { adminEmail, accountantEmail, password };
}

async function ensureTestProduct(): Promise<{ id: number; salePrice: number; purchasePrice: number; tva: number }> {
  const ref = `TEST-VCLR-${Date.now()}`;
  const salePrice = 10000;
  const purchasePrice = 6000;
  const tva = 19;

  const prodRes = await query(
    `INSERT INTO products (reference, name, slug, brand, purchase_price, sale_price, min_order_qty, min_stock_alert, unit, tva, published, active)
     VALUES ($1, 'Perceuse Test Vérification', $2, 'Bosch', $3, $4, 1, 2, 'PIECE', $5, true, true)
     RETURNING id`,
    [ref, ref.toLowerCase(), purchasePrice, salePrice, tva]
  );
  const productId = prodRes.rows[0].id;

  await query(
    `INSERT INTO stock (product_id, physical_quantity, reserved_quantity)
     VALUES ($1, 50, 0)
     ON CONFLICT (product_id) DO UPDATE SET physical_quantity = 50, reserved_quantity = 0`,
    [productId]
  );

  // Ensure default walk-in client exists
  const compRes = await query(`SELECT id FROM clients WHERE is_default = true OR code = 'CLT-COMPTOIR' LIMIT 1`);
  if (compRes.rows.length === 0) {
    await query(
      `INSERT INTO clients (code, name, status, is_default, credit_limit)
       VALUES ('CLT-COMPTOIR', 'Client Comptoir', 'ACTIVE', true, 0)`
    );
  }

  return { id: productId, salePrice, purchasePrice, tva };
}

async function getStock(productId: number): Promise<{ physical: number; reserved: number }> {
  const res = await query('SELECT physical_quantity, reserved_quantity FROM stock WHERE product_id = $1', [productId]);
  return {
    physical: Number(res.rows[0]?.physical_quantity || 0),
    reserved: Number(res.rows[0]?.reserved_quantity || 0),
  };
}

async function runTests() {
  console.log('\n=================================================================');
  console.log('--- VERIFICATION: OFFLINE CLIENTS, LEDGER, RETURNS & REFUNDS ---');
  console.log('=================================================================\n');

  const { app } = await import('../server.js');
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  const ts = Date.now();

  try {
    const { adminEmail, accountantEmail, password } = await ensureStaffUsers();
    const product = await ensureTestProduct();
    const unitTtc = round2(product.salePrice * (1 + product.tva / 100)); // 11,900 DA

    // Login as ADMIN & ACCOUNTANT
    const adminLogin = await req(baseUrl, 'POST', '/auth/login', undefined, { email: adminEmail, password });
    assert(adminLogin.status === 200, 'Admin login succeeded');
    const adminToken = adminLogin.json.data.token;

    const accLogin = await req(baseUrl, 'POST', '/auth/login', undefined, { email: accountantEmail, password });
    assert(accLogin.status === 200, 'Accountant login succeeded');
    const accToken = accLogin.json.data.token;

    // -----------------------------------------------------------------
    // 1. Offline B2B & Individual Client Creation + Opening Balance (as ACCOUNTANT)
    // -----------------------------------------------------------------
    console.log('\n[1] Offline B2B & Individual Clients + Opening Balance...');
    const b2bRes = await req(baseUrl, 'POST', '/admin/clients', accToken, {
      clientType: 'B2B',
      name: `SARL Offline B2B ${ts}`,
      phone: `0551${String(ts).slice(-6)}`,
      rc: `RC-${ts}`,
      nif: `NIF-${ts}`,
      creditLimit: 200000,
      openingBalance: 15000,
    });
    assert(b2bRes.status === 201, 'Accountant created offline B2B client');
    const b2bClient = b2bRes.json.data;
    assert(b2bClient.client_type === 'B2B', 'B2B client_type stored');
    assert(b2bClient.user_id === null, 'Offline B2B client has user_id = null');
    assert(Number(b2bClient.current_balance) === 15000, 'Opening balance 15,000 DA applied to current_balance');

    const indivRes = await req(baseUrl, 'POST', '/admin/clients', accToken, {
      clientType: 'INDIVIDUAL',
      name: `Karim Artisan ${ts}`,
      phone: `0552${String(ts).slice(-6)}`,
      creditLimit: 40000,
    });
    assert(indivRes.status === 201, 'Accountant created offline INDIVIDUAL client without RC/NIF');
    const indivClient = indivRes.json.data;
    assert(indivClient.client_type === 'INDIVIDUAL', 'INDIVIDUAL client_type stored');
    assert(indivClient.rc === null && indivClient.nif === null, 'Fiscal IDs are null for individual client');

    // Edit client profile & creditLimit as ACCOUNTANT
    const editRes = await req(baseUrl, 'PATCH', `/admin/clients/${indivClient.id}`, accToken, {
      creditLimit: 60000,
      wilaya: 'Alger',
    });
    assert(editRes.status === 200, 'Accountant edited offline client creditLimit');
    assert(Number(editRes.json.data.credit_limit) === 60000, 'Credit limit updated to 60,000 DA');

    // -----------------------------------------------------------------
    // 2. POS Partial Payment (Acompte) + Immediate Facture (NO double-debit!)
    // -----------------------------------------------------------------
    console.log('\n[2] POS Partial Payment + Facture (Single-Debit Verification)...');
    const stockBeforePos = await getStock(product.id);
    const posQty = 2; // 2 * 11,900 = 23,800 DA TTC
    const expectedPosTtc = round2(unitTtc * posQty);
    const partialPaid = 5000;
    const expectedRemainder = round2(expectedPosTtc - partialPaid); // 18,800 DA

    const posRes = await req(baseUrl, 'POST', '/admin/pos/sale', accToken, {
      clientId: indivClient.id,
      paymentMethod: 'CASH',
      amountPaid: partialPaid,
      amountTendered: 5000,
      issueFacture: true,
      items: [{ productId: product.id, quantity: posQty }],
    });
    assert(posRes.status === 201, `POS partial sale + immediate facture succeeded (${posRes.json?.error?.message || 'ok'})`);
    const posOrder = posRes.json.data.order;
    assert(posRes.json.data.facture !== null, 'Official facture was generated');
    assert(Number(posRes.json.data.payment.amountPaid) === partialPaid, 'Receipt reports 5,000 DA paid');
    assert(Number(posRes.json.data.payment.remainingCreditDue) === expectedRemainder, `Receipt reports ${expectedRemainder} DA credit remainder`);

    const stockAfterPos = await getStock(product.id);
    assert(stockAfterPos.physical === stockBeforePos.physical - posQty, 'Physical stock decremented by 2 at POS');

    const ledgerAfterPos = await req(baseUrl, 'GET', `/admin/clients/${indivClient.id}/ledger`, accToken);
    const invoiceDebits = ledgerAfterPos.json.data.transactions.filter((t: any) => t.type === 'INVOICE');
    assert(invoiceDebits.length === 1, 'Exactly ONE INVOICE debit posted (ZERO double-debit with Facture!)');
    assert(
      Number(ledgerAfterPos.json.data.summary.currentBalance) === expectedRemainder,
      `Client balance equals exact unpaid remainder (${expectedRemainder} DA)`
    );

    // Walk-in partial / credit must fail
    const walkinCreditRes = await req(baseUrl, 'POST', '/admin/pos/sale', accToken, {
      paymentMethod: 'CASH',
      amountPaid: 1000,
      items: [{ productId: product.id, quantity: 1 }],
    });
    assert(
      walkinCreditRes.status === 422 && walkinCreditRes.json.error.code === 'CREDIT_FORBIDDEN_FOR_WALKIN',
      'Walk-in partial payment blocked with 422 CREDIT_FORBIDDEN_FOR_WALKIN'
    );

    // -----------------------------------------------------------------
    // 3. Online Activation via Copyable Link (Offline -> Online Portal Inheritance)
    // -----------------------------------------------------------------
    console.log('\n[3] Staff-Initiated Online Activation & Full History Inheritance...');
    const indivEmail = `karim_${ts}@client.dz`;
    const actGenRes = await req(baseUrl, 'POST', `/admin/clients/${indivClient.id}/activate-online`, accToken, {
      email: indivEmail,
    });
    assert(actGenRes.status === 201, 'Accountant generated copyable online activation link');
    const actToken = actGenRes.json.data.token;
    assert(Boolean(actToken) && actGenRes.json.data.activationPath.includes(actToken), 'Activation path returned');

    const inspectRes = await req(baseUrl, 'GET', `/auth/activate-account?token=${encodeURIComponent(actToken)}`);
    assert(inspectRes.status === 200 && inspectRes.json.data.clientId === indivClient.id, 'Public inspect endpoint resolves client');

    const activateSubmitRes = await req(baseUrl, 'POST', '/auth/activate-account', undefined, {
      token: actToken,
      password: 'ClientPass2026!',
    });
    assert(activateSubmitRes.status === 200 && Boolean(activateSubmitRes.json.data.token), 'Client activated account and received JWT');
    const clientToken = activateSubmitRes.json.data.token;

    // Replay same token -> must fail
    const replayRes = await req(baseUrl, 'POST', '/auth/activate-account', undefined, {
      token: actToken,
      password: 'ClientPass2026!',
    });
    assert(replayRes.status === 400 && replayRes.json.error.code === 'INVALID_TOKEN', 'Reusing activation token rejected');

    // Verify client portal immediately inherits POS order & balance
    const portalStmt = await req(baseUrl, 'GET', '/portal/me/statement', clientToken);
    assert(
      portalStmt.status === 200 && Number(portalStmt.json.data.summary.currentBalance) === expectedRemainder,
      `Activated client portal statement inherits historical POS balance (${expectedRemainder} DA)`
    );
    const portalOrders = await req(baseUrl, 'GET', '/portal/orders', clientToken);
    assert(
      portalOrders.status === 200 && portalOrders.json.data.some((o: any) => o.id === posOrder.id),
      'Activated client sees prior in-shop POS order in /portal/orders'
    );

    // -----------------------------------------------------------------
    // 4. Online Credit Exposure Guard + Delivery-Based Debt Posting
    // -----------------------------------------------------------------
    console.log('\n[4] Online Effective Credit Exposure Guard & Delivery Debt Rule...');
    // Client creditLimit = 60,000, currentBalance = 18,800 -> available = 41,200 DA.
    // Order 1: 3 units = 35,700 DA -> fits (18,800 + 35,700 = 54,500 <= 60,000).
    await req(baseUrl, 'PUT', `/portal/cart/items/${product.id}`, clientToken, { quantity: 3 });
    const onlineOrder1Res = await req(baseUrl, 'POST', '/portal/orders', clientToken, {
      paymentMethod: 'ON_CREDIT',
      fulfillmentType: 'PICKUP',
    });
    assert(onlineOrder1Res.status === 201, 'Online credit Order #1 (35,700 DA) placed');
    const onlineOrder1 = onlineOrder1Res.json.data;

    // Balance must NOT have increased yet (still PENDING)
    const balWhilePending = await req(baseUrl, 'GET', '/portal/me/balance', clientToken);
    assert(
      Number(balWhilePending.json.data.currentBalance) === expectedRemainder,
      'Pending online credit order does NOT debit ledger before delivery'
    );
    assert(
      Number(balWhilePending.json.data.pendingCreditExposure) === round2(unitTtc * 3),
      'Pending credit exposure tracked accurately (35,700 DA)'
    );

    // Order 2: 1 unit = 11,900 DA -> 54,500 + 11,900 = 66,400 > 60,000 -> MUST BE BLOCKED!
    await req(baseUrl, 'PUT', `/portal/cart/items/${product.id}`, clientToken, { quantity: 1 });
    const onlineOrder2Res = await req(baseUrl, 'POST', '/portal/orders', clientToken, {
      paymentMethod: 'ON_CREDIT',
      fulfillmentType: 'PICKUP',
    });
    assert(
      onlineOrder2Res.status === 422 && onlineOrder2Res.json.error.code === 'CREDIT_LIMIT_EXCEEDED',
      'Second pending credit order exceeding effective exposure blocked with 422 CREDIT_LIMIT_EXCEEDED'
    );

    // Deliver Order #1 with 10,000 DA partial cash collected on handoff
    for (const st of ['CONFIRMED', 'PREPARING', 'READY']) {
      const tr = await req(baseUrl, 'PATCH', `/admin/orders/${onlineOrder1.id}/status`, accToken, { status: st });
      assert(tr.status === 200, `Online Order #1 transitioned to ${st}`);
    }
    const deliverRes = await req(baseUrl, 'PATCH', `/admin/orders/${onlineOrder1.id}/status`, accToken, {
      status: 'DELIVERED',
      amountPaid: 10000,
      paymentMethod: 'CASH',
      note: 'Remis au client avec acompte 10 000 DA',
    });
    assert(deliverRes.status === 200, 'Online Order #1 delivered with 10,000 DA immediate payment');

    const expectedBalAfterDeliver = round2(expectedRemainder + unitTtc * 3 - 10000); // 18,800 + 35,700 - 10,000 = 44,500
    const balAfterDeliver = await req(baseUrl, 'GET', '/portal/me/balance', clientToken);
    assert(
      Number(balAfterDeliver.json.data.currentBalance) === expectedBalAfterDeliver,
      `Delivered online order debited + credited atomically (balance = ${expectedBalAfterDeliver} DA)`
    );

    // Issue + Void Facture on Order #1 -> must NOT double-debit OR erase delivered debt!
    const facRes = await req(baseUrl, 'POST', `/admin/factures/orders/${onlineOrder1.id}/facture`, accToken, {
      docType: 'FACTURE',
      paymentMode: 'ON_CREDIT',
    });
    assert(facRes.status === 201, 'Facture issued for delivered online order');
    const balAfterFac = await req(baseUrl, 'GET', '/portal/me/balance', clientToken);
    assert(
      Number(balAfterFac.json.data.currentBalance) === expectedBalAfterDeliver,
      'Issuing Facture after delivery did NOT double-debit balance'
    );

    const voidRes = await req(baseUrl, 'POST', `/admin/factures/${facRes.json.data.id}/annuler`, accToken, {
      voidReason: 'Correction erreur NIF sur entête facture',
    });
    assert(voidRes.status === 200, 'Facture voided for header correction');
    const balAfterVoid = await req(baseUrl, 'GET', '/portal/me/balance', clientToken);
    assert(
      Number(balAfterVoid.json.data.currentBalance) === expectedBalAfterDeliver,
      'Voiding Facture did NOT erroneously erase delivered merchandise debt'
    );

    // -----------------------------------------------------------------
    // 5. Duplicate Self-Registration Matching & Linking (ADMIN)
    // -----------------------------------------------------------------
    console.log('\n[5] Duplicate Pending Signup Detection & Linking to Offline Client...');
    const sharedPhone = `0559${String(ts).slice(-6)}`;
    const dupOfflineRes = await req(baseUrl, 'POST', '/admin/clients', accToken, {
      clientType: 'B2B',
      name: `ETS Doublon Test ${ts}`,
      phone: sharedPhone,
      creditLimit: 80000,
      openingBalance: 12000,
    });
    assert(dupOfflineRes.status === 201, 'Created offline client with 12,000 DA opening balance');
    const dupOffline = dupOfflineRes.json.data;

    const selfRegRes = await req(baseUrl, 'POST', '/auth/register', undefined, {
      email: `doublon_${ts}@client.dz`,
      password: 'DupPassword2026!',
      fullName: 'Reda Doublon',
      phone: sharedPhone,
      companyName: `ETS Doublon Test ${ts}`,
      wilaya: 'Sétif',
    });
    assert(selfRegRes.status === 201, 'Offline client self-registered online (creating PENDING shell)');
    const pendingClientId = selfRegRes.json.data.client.id;

    const matchesRes = await req(baseUrl, 'GET', `/admin/clients/${pendingClientId}/matches`, adminToken);
    assert(
      matchesRes.status === 200 && matchesRes.json.data.some((m: any) => m.id === dupOffline.id),
      'Duplicate detector found matching existing offline client'
    );

    const linkRes = await req(baseUrl, 'POST', `/admin/clients/${pendingClientId}/link-existing`, adminToken, {
      targetClientId: dupOffline.id,
      mergeMissingFields: true,
    });
    assert(linkRes.status === 200, 'Admin linked PENDING self-registration onto existing offline client');
    assert(Number(linkRes.json.data.current_balance) === 12000, 'Existing 12,000 DA offline balance preserved');
    assert(linkRes.json.data.wilaya === 'Sétif', 'Missing field (wilaya) merged from registration');

    const checkDeleted = await req(baseUrl, 'GET', `/admin/clients/${pendingClientId}`, adminToken);
    assert(checkDeleted.status === 404, 'Empty duplicate PENDING client row removed cleanly');

    // -----------------------------------------------------------------
    // 6. Partial Merchandise Returns (GOOD restock + DEFECTIVE no-restock) & Guard
    // -----------------------------------------------------------------
    console.log('\n[6] Partial Returns (Restock & Defective) + Over-Return Guard...');
    const posDetailRes = await req(baseUrl, 'GET', `/admin/orders/${posOrder.id}`, accToken);
    const posOrderItemId = posDetailRes.json.data.items[0].id;
    const stockBeforeRet = await getStock(product.id);

    // Return #1: 1 unit GOOD -> restock + CREDIT_NOTE
    const ret1Res = await req(baseUrl, 'POST', `/admin/orders/${posOrder.id}/returns`, accToken, {
      items: [{ orderItemId: posOrderItemId, quantity: 1, condition: 'GOOD', restock: true }],
      settlementMode: 'CREDIT_NOTE',
      reason: 'Client a pris une unité en trop',
    });
    assert(ret1Res.status === 201, 'Partial return #1 (GOOD, CREDIT_NOTE) processed');
    const stockAfterRet1 = await getStock(product.id);
    assert(stockAfterRet1.physical === stockBeforeRet.physical + 1, 'Restockable return incremented physical stock by +1');

    const expectedBalAfterRet1 = round2(expectedBalAfterDeliver - unitTtc); // 44,500 - 11,900 = 32,600
    const balAfterRet1 = await req(baseUrl, 'GET', '/portal/me/balance', clientToken);
    assert(
      Number(balAfterRet1.json.data.currentBalance) === expectedBalAfterRet1,
      `CREDIT_NOTE reduced client debt by ${unitTtc} DA (balance = ${expectedBalAfterRet1} DA)`
    );

    // Return #2: 1 unit DEFECTIVE -> NO restock + immediate CASH REFUND
    const ret2Res = await req(baseUrl, 'POST', `/admin/orders/${posOrder.id}/returns`, accToken, {
      items: [{ orderItemId: posOrderItemId, quantity: 1, condition: 'DEFECTIVE', restock: false }],
      settlementMode: 'REFUND',
      refundMethod: 'CASH',
      reason: 'Mandrin défectueux à la mise en marche',
    });
    assert(ret2Res.status === 201 && ret2Res.json.data.refund?.refund_number, 'Partial return #2 (DEFECTIVE, CASH REFUND) processed');
    const stockAfterRet2 = await getStock(product.id);
    assert(stockAfterRet2.physical === stockAfterRet1.physical, 'Defective return did NOT increment sellable physical stock');

    const balAfterRet2 = await req(baseUrl, 'GET', '/portal/me/balance', clientToken);
    assert(
      Number(balAfterRet2.json.data.currentBalance) === expectedBalAfterRet1,
      'Return settled via immediate REFUND kept net client balance unchanged (CREDIT_NOTE + REFUND)'
    );

    // Return #3: Attempt returning 1 more unit (2/2 already returned) -> MUST FAIL 422!
    const overRetRes = await req(baseUrl, 'POST', `/admin/orders/${posOrder.id}/returns`, accToken, {
      items: [{ orderItemId: posOrderItemId, quantity: 1, condition: 'GOOD', restock: true }],
      settlementMode: 'CREDIT_NOTE',
      reason: 'Tentative sur-retour',
    });
    assert(
      overRetRes.status === 422 && overRetRes.json.error.code === 'RETURN_QTY_EXCEEDED',
      'Over-returning blocked with 422 RETURN_QTY_EXCEEDED'
    );

    // -----------------------------------------------------------------
    // 7. Walk-In Cash Return & Standalone Avoir Refund + Manual Adjustment
    // -----------------------------------------------------------------
    console.log('\n[7] Walk-In Cash Return, Overpayment Avoir, Standalone Refund & Adjustment...');
    const walkinSaleRes = await req(baseUrl, 'POST', '/admin/pos/sale', accToken, {
      paymentMethod: 'CASH',
      items: [{ productId: product.id, quantity: 1 }],
    });
    assert(walkinSaleRes.status === 201, 'Walk-in cash sale succeeded');
    const walkinOrderDetail = await req(baseUrl, 'GET', `/admin/orders/${walkinSaleRes.json.data.order.id}`, accToken);
    const walkinItemId = walkinOrderDetail.json.data.items[0].id;

    const walkinCreditNoteRet = await req(baseUrl, 'POST', `/admin/orders/${walkinSaleRes.json.data.order.id}/returns`, accToken, {
      items: [{ orderItemId: walkinItemId, quantity: 1, condition: 'GOOD', restock: true }],
      settlementMode: 'CREDIT_NOTE',
      reason: 'Test avoir interdit passager',
    });
    assert(
      walkinCreditNoteRet.status === 422 && walkinCreditNoteRet.json.error.code === 'CREDIT_NOTE_FORBIDDEN_FOR_WALKIN',
      'Walk-in CREDIT_NOTE return blocked with 422'
    );

    const walkinCashRet = await req(baseUrl, 'POST', `/admin/orders/${walkinSaleRes.json.data.order.id}/returns`, accToken, {
      items: [{ orderItemId: walkinItemId, quantity: 1, condition: 'GOOD', restock: true }],
      settlementMode: 'REFUND',
      refundMethod: 'CASH',
      reason: 'Client passager a retourné la perceuse neuve',
    });
    assert(walkinCashRet.status === 201 && Boolean(walkinCashRet.json.data.refund?.refund_number), 'Walk-in cash return + refund succeeded');

    // Overpay indivClient to create a -10,000 DA Avoir, then test standalone refund
    const overpayAmount = round2(expectedBalAfterRet1 + 10000);
    const payRes = await req(baseUrl, 'POST', `/admin/clients/${indivClient.id}/payments`, accToken, {
      amount: overpayAmount,
      method: 'TRANSFER',
      reference: `VIR-${ts}`,
      allocations: [{ orderId: onlineOrder1.id, amount: 25700 }],
    });
    assert(payRes.status === 201, 'Payment with explicit per-order allocation recorded (creating 10,000 DA avoir)');

    const balAvoir = await req(baseUrl, 'GET', '/portal/me/balance', clientToken);
    assert(Number(balAvoir.json.data.currentBalance) === -10000, 'Overpayment resulted in -10,000 DA client Avoir');

    // Refund exceeding avoir -> must fail 422
    const badRefundRes = await req(baseUrl, 'POST', `/admin/clients/${indivClient.id}/refunds`, accToken, {
      amount: 15000,
      method: 'CASH',
      reason: 'Trop élevé',
    });
    assert(
      badRefundRes.status === 422 && badRefundRes.json.error.code === 'REFUND_EXCEEDS_CLIENT_CREDIT',
      'Standalone refund exceeding client avoir blocked with 422 REFUND_EXCEEDS_CLIENT_CREDIT'
    );

    // Valid standalone refund of 10,000 DA -> brings balance to 0
    const goodRefundRes = await req(baseUrl, 'POST', `/admin/clients/${indivClient.id}/refunds`, accToken, {
      amount: 10000,
      method: 'CASH',
      reason: 'Remboursement trop-perçu au comptoir',
    });
    assert(goodRefundRes.status === 201, 'Standalone avoir refund (10,000 DA) recorded');
    const balSettled = await req(baseUrl, 'GET', '/portal/me/balance', clientToken);
    assert(Number(balSettled.json.data.currentBalance) === 0, 'Client balance settled cleanly to 0 DA');

    // Manual Adjustment on B2B client (15,000 - 2,000 = 13,000 DA)
    const adjRes = await req(baseUrl, 'POST', `/admin/clients/${b2bClient.id}/adjustments`, accToken, {
      direction: 'CREDIT',
      amount: 2000,
      reason: 'Remise commerciale de fin de trimestre',
    });
    assert(adjRes.status === 201 && Number(adjRes.json.data.running_balance) === 13000, 'Manual CREDIT adjustment reduced B2B balance to 13,000 DA');

    // -----------------------------------------------------------------
    // 8. Financial Report Reconciliation (Dashboard & P&L)
    // -----------------------------------------------------------------
    console.log('\n[8] Reports Reconciliation (Net Cash & Returned Stock COGS)...');
    const dashRes = await req(baseUrl, 'GET', '/admin/reports/dashboard', adminToken);
    assert(dashRes.status === 200, 'Dashboard KPIs loaded');
    const mtd = dashRes.json.data.monthToDate;
    assert(Number(mtd.refundsIssued) > 0, `Dashboard tracks MTD refunds issued (${mtd.refundsIssued} DA)`);
    assert(
      round2(Number(mtd.paymentsReceived) - Number(mtd.refundsIssued)) === round2(Number(mtd.netCashCollected)),
      `Dashboard netCashCollected reconciles (${mtd.paymentsReceived} - ${mtd.refundsIssued} = ${mtd.netCashCollected})`
    );

    const todayStr = new Date().toISOString().substring(0, 10);
    const pnlRes = await req(
      baseUrl,
      'GET',
      `/admin/reports/income-statement?from=${todayStr}&to=${todayStr}`,
      adminToken
    );
    assert(pnlRes.status === 200, 'Income Statement (P&L) loaded');
    const pnl = pnlRes.json.data;
    assert(Number(pnl.revenue.returnsHT) >= 30000, `P&L reflects returned revenue HT (${pnl.revenue.returnsHT} DA)`);
    assert(Number(pnl.cogs.returnedStockCogs) >= 12000, `P&L deducts restocked return COGS (${pnl.cogs.returnedStockCogs} DA)`);

    console.log('\n✅ ALL VERIFICATION ASSERTIONS PASSED!\n');
  } finally {
    server.close();
    await pool.end();
  }
}

runTests().catch((err) => {
  console.error('\n❌ VERIFICATION FAILED:', err);
  process.exit(1);
});
