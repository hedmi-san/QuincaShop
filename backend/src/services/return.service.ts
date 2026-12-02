import { query, withTransaction, round2 } from '../db/index.js';
import { nextNumber } from './numbering.service.js';
import { recordTransaction } from './ledger.service.js';
import { createNotification } from './notification.service.js';
import { logAudit } from './audit.service.js';

export class ReturnError extends Error {
  statusCode: number;
  code: string;
  details?: any;

  constructor(message: string, statusCode = 400, code = 'RETURN_ERROR', details?: any) {
    super(message);
    this.name = 'ReturnError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export type ReturnSettlementMode = 'CREDIT_NOTE' | 'REFUND';
export type RefundMethod = 'CASH' | 'CHECK' | 'TRANSFER';
export type ReturnCondition = 'GOOD' | 'DEFECTIVE';

export interface CreateOrderReturnInput {
  orderId: number;
  items: Array<{
    orderItemId: number;
    quantity: number;
    condition?: ReturnCondition;
    restock?: boolean;
  }>;
  settlementMode: ReturnSettlementMode;
  refundMethod?: RefundMethod;
  refundReference?: string;
  reason: string;
  userId: number;
  ipAddress?: string;
}

const METHOD_LABELS: Record<RefundMethod, string> = {
  CASH: 'Espèces',
  CHECK: 'Chèque',
  TRANSFER: 'Virement',
};

export async function createOrderReturn(input: CreateOrderReturnInput) {
  if (!input.reason || input.reason.trim().length < 3) {
    throw new ReturnError('Le motif du retour est obligatoire (min. 3 caractères)', 400, 'VALIDATION_FAILED');
  }
  if (!input.items || input.items.length === 0) {
    throw new ReturnError('Sélectionnez au moins un article à retourner', 400, 'VALIDATION_FAILED');
  }

  return withTransaction(async (tx) => {
    // 1. Lock order and load client info
    const orderRes = await tx.query(
      `SELECT o.*, c.name AS client_name, c.code AS client_code, c.is_default AS client_is_default,
              c.user_id AS client_user_id, c.email AS client_email
       FROM orders o
       JOIN clients c ON c.id = o.client_id
       WHERE o.id = $1 FOR UPDATE OF o`,
      [input.orderId]
    );

    if (orderRes.rows.length === 0) {
      throw new ReturnError('Commande introuvable', 404, 'ENTITY_NOT_FOUND');
    }
    const order = orderRes.rows[0];

    if (!['DELIVERED', 'COMPLETED'].includes(order.status)) {
      throw new ReturnError(
        'Seules les commandes livrées ou clôturées peuvent faire l’objet d’un retour marchandise.',
        422,
        'ORDER_NOT_RETURNABLE'
      );
    }

    const isWalkin = Boolean(order.client_is_default) || order.client_code === 'CLT-COMPTOIR';
    if (isWalkin && input.settlementMode === 'CREDIT_NOTE') {
      throw new ReturnError(
        'Le client comptoir anonyme ne peut pas recevoir d’avoir sur compte. Choisissez un remboursement immédiat.',
        422,
        'CREDIT_NOTE_FORBIDDEN_FOR_WALKIN'
      );
    }

    if (input.settlementMode === 'REFUND' && !input.refundMethod) {
      throw new ReturnError(
        'Le mode de remboursement (Espèces, Chèque ou Virement) est obligatoire.',
        400,
        'REFUND_METHOD_REQUIRED'
      );
    }

    // 2. Load order items & previously returned quantities
    const oiRes = await tx.query(
      `SELECT oi.*,
              COALESCE((
                SELECT SUM(ori.quantity)::int
                FROM order_return_items ori
                WHERE ori.order_item_id = oi.id
              ), 0) AS already_returned
       FROM order_items oi
       WHERE oi.order_id = $1
       ORDER BY oi.id ASC`,
      [order.id]
    );
    const oiMap: Record<number, any> = {};
    for (const row of oiRes.rows) {
      oiMap[row.id] = row;
    }

    // Merge duplicate orderItemId lines if caller passed them twice
    const mergedMap = new Map<
      number,
      { orderItemId: number; quantity: number; condition: ReturnCondition; restock: boolean }
    >();
    for (const reqItem of input.items) {
      const qty = Math.floor(Number(reqItem.quantity));
      if (isNaN(qty) || qty <= 0) {
        throw new ReturnError('La quantité retournée doit être un entier positif', 400, 'INVALID_QUANTITY');
      }
      const cond: ReturnCondition =
        reqItem.condition === 'DEFECTIVE' || reqItem.restock === false ? 'DEFECTIVE' : 'GOOD';
      const restock = cond === 'GOOD' && reqItem.restock !== false;

      const existing = mergedMap.get(reqItem.orderItemId);
      if (existing) {
        existing.quantity += qty;
        if (cond === 'DEFECTIVE') {
          existing.condition = 'DEFECTIVE';
          existing.restock = false;
        }
      } else {
        mergedMap.set(reqItem.orderItemId, {
          orderItemId: reqItem.orderItemId,
          quantity: qty,
          condition: cond,
          restock,
        });
      }
    }

    // 3. Validate each return line & calculate monetary totals from locked order_items prices
    let totalHt = 0;
    let totalTva = 0;
    const preparedLines: Array<{
      orderItemId: number;
      productId: number;
      productName: string;
      reference: string;
      quantity: number;
      unitPrice: number;
      purchasePriceSnapshot: number;
      tva: number;
      restock: boolean;
      condition: ReturnCondition;
    }> = [];

    for (const line of mergedMap.values()) {
      const oi = oiMap[line.orderItemId];
      if (!oi) {
        throw new ReturnError(
          `Ligne de commande #${line.orderItemId} introuvable dans ${order.order_number}`,
          404,
          'ORDER_ITEM_NOT_FOUND'
        );
      }

      const maxReturnable = Number(oi.quantity) - Number(oi.already_returned || 0);
      if (line.quantity > maxReturnable) {
        throw new ReturnError(
          `Quantité retournée supérieure au maximum autorisé pour "${oi.product_name}" (Maximum retournable : ${maxReturnable}, Demandé : ${line.quantity})`,
          422,
          'RETURN_QTY_EXCEEDED',
          {
            orderItemId: oi.id,
            productName: oi.product_name,
            ordered: Number(oi.quantity),
            alreadyReturned: Number(oi.already_returned || 0),
            maxReturnable,
            requested: line.quantity,
          }
        );
      }

      const unitPrice = Number(oi.unit_price);
      const tva = Number(oi.tva || 19);
      const lineHt = round2(unitPrice * line.quantity);
      const lineTva = round2((lineHt * tva) / 100);
      totalHt += lineHt;
      totalTva += lineTva;

      preparedLines.push({
        orderItemId: oi.id,
        productId: oi.product_id,
        productName: oi.product_name,
        reference: oi.reference,
        quantity: line.quantity,
        unitPrice,
        purchasePriceSnapshot: Number(oi.purchase_price_snapshot || 0),
        tva,
        restock: line.restock,
        condition: line.condition,
      });
    }

    totalHt = round2(totalHt);
    totalTva = round2(totalTva);
    const totalTtc = round2(totalHt + totalTva);

    // 4. Generate return number (RET-YYYY-0001) & insert order_returns
    const returnNumber = await nextNumber(tx, 'RET');
    const retRes = await tx.query(
      `INSERT INTO order_returns (
        return_number, order_id, client_id, settlement_mode,
        total_ht, total_tva, total_ttc, reason, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        returnNumber,
        order.id,
        order.client_id,
        input.settlementMode,
        totalHt,
        totalTva,
        totalTtc,
        input.reason.trim(),
        input.userId,
      ]
    );
    const orderReturn = retRes.rows[0];

    // 5. Lock stock rows in deterministic product_id order for restockable items
    const restockProductIds = Array.from(
      new Set(preparedLines.filter((l) => l.restock).map((l) => l.productId))
    ).sort((a, b) => a - b);

    if (restockProductIds.length > 0) {
      await tx.query(
        'SELECT product_id FROM stock WHERE product_id = ANY($1) ORDER BY product_id FOR UPDATE',
        [restockProductIds]
      );
    }

    // 6. Insert return items & restock good items
    const insertedItems = [];
    for (const line of preparedLines) {
      const itemRes = await tx.query(
        `INSERT INTO order_return_items (
          return_id, order_item_id, product_id, product_name, reference,
          quantity, unit_price, purchase_price_snapshot, tva, restock, condition
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *`,
        [
          orderReturn.id,
          line.orderItemId,
          line.productId,
          line.productName,
          line.reference,
          line.quantity,
          line.unitPrice,
          line.purchasePriceSnapshot,
          line.tva,
          line.restock,
          line.condition,
        ]
      );
      insertedItems.push(itemRes.rows[0]);

      if (line.restock) {
        await tx.query(
          `INSERT INTO stock (product_id, physical_quantity, reserved_quantity)
           VALUES ($1, $2, 0)
           ON CONFLICT (product_id)
           DO UPDATE SET physical_quantity = stock.physical_quantity + $2, updated_at = NOW()`,
          [line.productId, line.quantity]
        );

        await tx.query(
          `INSERT INTO stock_movements (
            product_id, movement_type, quantity_change, reference, notes, created_by
          ) VALUES ($1, 'RETURN', $2, $3, $4, $5)`,
          [
            line.productId,
            line.quantity,
            returnNumber,
            `Retour client (${order.order_number}) - Bon état : ${input.reason.trim()}`,
            input.userId,
          ]
        );
      }
    }

    // 7. Financial settlement (ledger CREDIT_NOTE and/or client_refunds + ledger REFUND)
    let refundRecord: any = null;

    if (!isWalkin) {
      await recordTransaction(tx, {
        clientId: order.client_id,
        type: 'CREDIT_NOTE',
        referenceType: 'RETURN',
        referenceId: orderReturn.id,
        debit: 0,
        credit: totalTtc,
        description: `Avoir retour ${returnNumber} (${order.order_number}) : ${input.reason.trim()}`,
        userId: input.userId,
      });
    }

    if (input.settlementMode === 'REFUND') {
      const refundMethod = input.refundMethod!;
      const refundNumber = await nextNumber(tx, 'RMB');
      const rfRes = await tx.query(
        `INSERT INTO client_refunds (
          refund_number, client_id, return_id, amount, method, reference, reason, refund_date, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_DATE, $8)
        RETURNING *`,
        [
          refundNumber,
          order.client_id,
          orderReturn.id,
          totalTtc,
          refundMethod,
          input.refundReference?.trim() || `Retour ${returnNumber}`,
          input.reason.trim(),
          input.userId,
        ]
      );
      refundRecord = rfRes.rows[0];

      if (!isWalkin) {
        await recordTransaction(tx, {
          clientId: order.client_id,
          type: 'REFUND',
          referenceType: 'REFUND',
          referenceId: refundRecord.id,
          debit: totalTtc,
          credit: 0,
          description: `Remboursement ${refundNumber} (${METHOD_LABELS[refundMethod] || refundMethod}) - Retour ${returnNumber}`,
          userId: input.userId,
        });
      }
    }

    // 8. Notify online client if applicable
    if (order.client_user_id) {
      const settlementText =
        input.settlementMode === 'REFUND'
          ? `remboursé par ${METHOD_LABELS[input.refundMethod!] || input.refundMethod}`
          : 'crédité en avoir sur votre compte';
      await createNotification(
        {
          userId: order.client_user_id,
          type: 'ORDER_RETURN_PROCESSED',
          title: `Retour ${returnNumber} enregistré`,
          body: `Votre retour sur la commande ${order.order_number} d'un montant de ${totalTtc.toLocaleString('fr-FR')} DA a été ${settlementText}.`,
          link: '/portal/me/statement',
          emailRecipient: order.client_email,
        },
        tx
      );
    }

    await logAudit(
      {
        userId: input.userId,
        action: 'ORDER_RETURN_CREATED',
        entityType: 'ORDER_RETURN',
        entityId: orderReturn.id,
        newValues: {
          returnNumber,
          orderId: order.id,
          orderNumber: order.order_number,
          settlementMode: input.settlementMode,
          totalTtc,
          refundNumber: refundRecord?.refund_number || null,
          itemsCount: insertedItems.length,
        },
        description: `Retour ${returnNumber} sur ${order.order_number} (${totalTtc} DA, ${input.settlementMode})`,
        ipAddress: input.ipAddress,
      },
      tx
    );

    return {
      ...orderReturn,
      items: insertedItems,
      refund: refundRecord,
    };
  });
}

export async function getOrderReturns(orderId: number) {
  const retRes = await query(
    `SELECT r.*,
            u.full_name AS created_by_name,
            rf.id AS refund_id,
            rf.refund_number,
            rf.method AS refund_method,
            rf.amount AS refund_amount,
            rf.reference AS refund_reference
     FROM order_returns r
     LEFT JOIN users u ON u.id = r.created_by
     LEFT JOIN client_refunds rf ON rf.return_id = r.id
     WHERE r.order_id = $1
     ORDER BY r.created_at DESC`,
    [orderId]
  );

  const returns = [];
  for (const r of retRes.rows) {
    const itemsRes = await query(
      'SELECT * FROM order_return_items WHERE return_id = $1 ORDER BY id ASC',
      [r.id]
    );
    returns.push({
      ...r,
      items: itemsRes.rows,
    });
  }
  return returns;
}
