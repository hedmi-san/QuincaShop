import pg from 'pg';
import { query, withTransaction, round2 } from '../db/index.js';
import { logAudit } from './audit.service.js';

export class LedgerError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'LEDGER_ERROR') {
    super(message);
    this.name = 'LedgerError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type TransactionType = 'INVOICE' | 'PAYMENT' | 'CREDIT_NOTE' | 'REFUND' | 'ADJUSTMENT';

export interface RecordTransactionInput {
  clientId: number;
  type: TransactionType;
  referenceType?: string;
  referenceId?: number;
  debit: number;
  credit: number;
  description: string;
  userId: number;
  transactionDate?: Date;
}

/**
 * Appends an immutable transaction into `client_transactions` and updates `clients.current_balance`.
 * MUST be executed inside an active PostgreSQL transaction (PoolClient) to ensure consistency.
 */
export async function recordTransaction(
  tx: pg.PoolClient,
  input: RecordTransactionInput
) {
  const debit = round2(Math.max(0, Number(input.debit) || 0));
  const credit = round2(Math.max(0, Number(input.credit) || 0));

  if (debit > 0 && credit > 0) {
    throw new LedgerError('Une écriture ne peut pas comporter simultanément un débit et un crédit positifs', 400, 'INVALID_LEDGER_AMOUNTS');
  }

  // 1. Lock client row
  const clRes = await tx.query(
    'SELECT id, name, current_balance, credit_limit FROM clients WHERE id = $1 FOR UPDATE',
    [input.clientId]
  );
  if (clRes.rows.length === 0) {
    throw new LedgerError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
  }
  const client = clRes.rows[0];

  const prevBalance = Number(client.current_balance || 0);
  const newBalance = round2(prevBalance + debit - credit);

  // 2. Insert append-only transaction
  const txRes = await tx.query(
    `INSERT INTO client_transactions (
      client_id, type, reference_type, reference_id,
      debit, credit, running_balance, description,
      transaction_date, created_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, NOW()), $10)
    RETURNING *`,
    [
      input.clientId,
      input.type,
      input.referenceType || null,
      input.referenceId || null,
      debit,
      credit,
      newBalance,
      input.description,
      input.transactionDate || null,
      input.userId,
    ]
  );

  // 3. Update client running balance
  await tx.query(
    'UPDATE clients SET current_balance = $1, updated_at = NOW() WHERE id = $2',
    [newBalance, input.clientId]
  );

  return txRes.rows[0];
}

/**
 * Checks whether a delivery/POS INVOICE debit has already been posted for a given order.
 */
export async function hasOrderInvoiceDebit(tx: pg.PoolClient, orderId: number): Promise<boolean> {
  const res = await tx.query(
    `SELECT 1 FROM client_transactions
     WHERE type = 'INVOICE'
       AND reference_type = 'ORDER'
       AND reference_id = $1
     LIMIT 1`,
    [orderId]
  );
  return res.rows.length > 0;
}

/**
 * Computes effective credit exposure for a client inside a transaction:
 * current_balance + sum(total_ttc of open undelivered ON_CREDIT orders).
 */
export async function getClientEffectiveExposure(
  tx: pg.PoolClient,
  clientId: number,
  excludeOrderId?: number
) {
  const clRes = await tx.query(
    'SELECT id, name, current_balance, credit_limit, is_default, code FROM clients WHERE id = $1 FOR UPDATE',
    [clientId]
  );
  if (clRes.rows.length === 0) {
    throw new LedgerError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
  }
  const client = clRes.rows[0];

  const params: any[] = [clientId];
  let excludeClause = '';
  if (excludeOrderId) {
    excludeClause = ' AND id <> $2';
    params.push(excludeOrderId);
  }

  const pendRes = await tx.query(
    `SELECT COALESCE(SUM(total_ttc), 0)::float AS pending_exposure
     FROM orders
     WHERE client_id = $1
       AND payment_method = 'ON_CREDIT'
       AND status IN ('PENDING', 'CONFIRMED', 'PREPARING', 'READY')${excludeClause}`,
    params
  );

  const currentBalance = round2(Number(client.current_balance || 0));
  const pendingCreditExposure = round2(Number(pendRes.rows[0]?.pending_exposure || 0));
  const creditLimit = round2(Number(client.credit_limit || 0));
  const effectiveExposure = round2(currentBalance + pendingCreditExposure);
  const availableCredit = round2(Math.max(0, creditLimit - effectiveExposure));

  return {
    client,
    currentBalance,
    pendingCreditExposure,
    effectiveExposure,
    creditLimit,
    availableCredit,
  };
}

export interface ManualAdjustmentInput {
  clientId: number;
  direction: 'DEBIT' | 'CREDIT';
  amount: number;
  reason: string;
  transactionDate?: string;
  userId: number;
  ipAddress?: string;
}

/**
 * Appends a manual ADJUSTMENT entry (debit or credit) to the immutable client ledger.
 */
export async function recordManualAdjustment(input: ManualAdjustmentInput) {
  const amount = round2(Number(input.amount));
  if (isNaN(amount) || amount <= 0) {
    throw new LedgerError('Le montant de l’ajustement doit être supérieur à zéro', 400, 'INVALID_AMOUNT');
  }
  if (!input.reason || input.reason.trim().length < 3) {
    throw new LedgerError('Le motif de l’ajustement est obligatoire (min. 3 caractères)', 400, 'VALIDATION_FAILED');
  }

  return withTransaction(async (tx) => {
    const clRes = await tx.query(
      'SELECT id, name, code, is_default, current_balance FROM clients WHERE id = $1 FOR UPDATE',
      [input.clientId]
    );
    if (clRes.rows.length === 0) {
      throw new LedgerError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
    }
    const client = clRes.rows[0];
    if (client.is_default || client.code === 'CLT-COMPTOIR') {
      throw new LedgerError(
        'Aucun ajustement de solde ne peut être effectué sur le client comptoir anonyme.',
        422,
        'ADJUSTMENT_FORBIDDEN_FOR_WALKIN'
      );
    }

    const isDebit = input.direction === 'DEBIT';
    const desc = `Ajustement manuel (${isDebit ? 'Débit' : 'Crédit'}) : ${input.reason.trim()}`;

    const entry = await recordTransaction(tx, {
      clientId: client.id,
      type: 'ADJUSTMENT',
      referenceType: 'ADJUSTMENT',
      debit: isDebit ? amount : 0,
      credit: isDebit ? 0 : amount,
      description: desc,
      userId: input.userId,
      transactionDate: input.transactionDate ? new Date(input.transactionDate) : undefined,
    });

    await logAudit(
      {
        userId: input.userId,
        action: 'LEDGER_ADJUSTMENT_RECORDED',
        entityType: 'CLIENT',
        entityId: client.id,
        oldValues: { current_balance: Number(client.current_balance || 0) },
        newValues: {
          transactionId: entry.id,
          direction: input.direction,
          amount,
          reason: input.reason.trim(),
          running_balance: Number(entry.running_balance),
        },
        description: `Ajustement ${input.direction} de ${amount} DA pour ${client.name} (${input.reason.trim()})`,
        ipAddress: input.ipAddress,
      },
      tx
    );

    return entry;
  });
}

/**
 * Retrieves the client's financial statement / sub-ledger (Extrait de Compte) with debit/credit columns and running balances.
 */
export async function getClientLedger(
  clientId: number,
  params?: {
    fromDate?: string;
    toDate?: string;
    type?: string;
    page?: number;
    pageSize?: number;
  }
) {
  const page = Math.max(1, Number(params?.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(params?.pageSize) || 30));
  const offset = (page - 1) * pageSize;

  // Verify client exists
  const clRes = await query(
    `SELECT c.id, c.code, c.name, c.client_type, c.user_id, c.is_default,
            c.credit_limit, c.current_balance, c.status,
            COALESCE((
              SELECT SUM(o.total_ttc)
              FROM orders o
              WHERE o.client_id = c.id
                AND o.payment_method = 'ON_CREDIT'
                AND o.status IN ('PENDING','CONFIRMED','PREPARING','READY')
            ), 0)::float AS pending_credit_exposure
     FROM clients c
     WHERE c.id = $1`,
    [clientId]
  );
  if (clRes.rows.length === 0) {
    throw new LedgerError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
  }
  const client = clRes.rows[0];

  const conditions: string[] = ['ct.client_id = $1'];
  const values: any[] = [clientId];
  let idx = 2;

  if (params?.fromDate) {
    conditions.push(`ct.transaction_date >= $${idx++}`);
    values.push(new Date(params.fromDate));
  }

  if (params?.toDate) {
    conditions.push(`ct.transaction_date <= $${idx++}`);
    values.push(new Date(params.toDate));
  }

  if (params?.type && params.type !== 'ALL') {
    conditions.push(`ct.type = $${idx++}`);
    values.push(params.type.toUpperCase());
  }

  const whereClause = conditions.join(' AND ');

  // Count total entries
  const countRes = await query(
    `SELECT COUNT(ct.id)::int AS total
     FROM client_transactions ct
     WHERE ${whereClause}`,
    values
  );
  const total = countRes.rows[0]?.total || 0;
  const totalPages = Math.ceil(total / pageSize) || 1;

  // Total debits and credits in period
  const totalsRes = await query(
    `SELECT
       COALESCE(SUM(ct.debit), 0)::float AS total_debits,
       COALESCE(SUM(ct.credit), 0)::float AS total_credits
     FROM client_transactions ct
     WHERE ${whereClause}`,
    values
  );

  // Paginated transactions
  const transValues = [...values, pageSize, offset];
  const transRes = await query(
    `SELECT
       ct.*,
       u.full_name AS created_by_name
     FROM client_transactions ct
     LEFT JOIN users u ON u.id = ct.created_by
     WHERE ${whereClause}
     ORDER BY ct.transaction_date ASC, ct.id ASC
     LIMIT $${idx++} OFFSET $${idx++}`,
    transValues
  );

  const currentBalance = Number(client.current_balance || 0);
  const creditLimit = Number(client.credit_limit || 0);
  const pendingCreditExposure = round2(Number(client.pending_credit_exposure || 0));
  const effectiveExposure = round2(currentBalance + pendingCreditExposure);
  const availableCredit = round2(Math.max(0, creditLimit - effectiveExposure));

  return {
    client: {
      id: client.id,
      code: client.code,
      name: client.name,
      clientType: client.client_type || 'B2B',
      hasOnlineAccount: Boolean(client.user_id),
      isDefault: Boolean(client.is_default),
      creditLimit,
      currentBalance,
      pendingCreditExposure,
      effectiveExposure,
      availableCredit,
      status: client.status,
    },
    summary: {
      totalDebits: round2(totalsRes.rows[0]?.total_debits || 0),
      totalCredits: round2(totalsRes.rows[0]?.total_credits || 0),
      currentBalance,
      creditLimit,
      pendingCreditExposure,
      effectiveExposure,
      availableCredit,
    },
    transactions: transRes.rows.map((r: any) => ({
      id: r.id,
      clientId: r.client_id,
      type: r.type,
      referenceType: r.reference_type,
      referenceId: r.reference_id,
      debit: Number(r.debit),
      credit: Number(r.credit),
      runningBalance: Number(r.running_balance),
      description: r.description,
      transactionDate: r.transaction_date,
      createdByName: r.created_by_name,
    })),
    meta: {
      page,
      pageSize,
      total,
      totalPages,
    },
  };
}

/**
 * Quick financial summary for a client.
 */
export async function getClientBalance(clientId: number) {
  const res = await query(
    `SELECT c.id, c.code, c.name, c.client_type, c.credit_limit, c.current_balance, c.status,
            COALESCE((
              SELECT SUM(o.total_ttc)
              FROM orders o
              WHERE o.client_id = c.id
                AND o.payment_method = 'ON_CREDIT'
                AND o.status IN ('PENDING','CONFIRMED','PREPARING','READY')
            ), 0)::float AS pending_credit_exposure
     FROM clients c
     WHERE c.id = $1`,
    [clientId]
  );
  if (res.rows.length === 0) {
    throw new LedgerError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
  }
  const client = res.rows[0];
  const currentBalance = Number(client.current_balance || 0);
  const creditLimit = Number(client.credit_limit || 0);
  const pendingCreditExposure = round2(Number(client.pending_credit_exposure || 0));
  const effectiveExposure = round2(currentBalance + pendingCreditExposure);
  const availableCredit = round2(Math.max(0, creditLimit - effectiveExposure));

  return {
    id: client.id,
    code: client.code,
    name: client.name,
    clientType: client.client_type || 'B2B',
    creditLimit,
    currentBalance,
    pendingCreditExposure,
    effectiveExposure,
    availableCredit,
    status: client.status,
  };
}

