import { query, withTransaction, round2 } from '../db/index.js';
import { nextNumber } from './numbering.service.js';
import { recordTransaction } from './ledger.service.js';
import { createNotification } from './notification.service.js';
import { logAudit } from './audit.service.js';

export class RefundError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'REFUND_ERROR') {
    super(message);
    this.name = 'RefundError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type RefundMethod = 'CASH' | 'CHECK' | 'TRANSFER';

export interface RecordClientRefundInput {
  clientId: number;
  amount: number;
  method: RefundMethod;
  reference?: string;
  reason: string;
  refundDate?: string;
  userId: number;
  ipAddress?: string;
}

const METHOD_LABELS: Record<RefundMethod, string> = {
  CASH: 'Espèces',
  CHECK: 'Chèque',
  TRANSFER: 'Virement',
};

/**
 * Records a standalone cash/check/transfer refund to a named client who has an available
 * credit balance (current_balance < 0, e.g. from overpayment or a prior return credit note).
 */
export async function recordClientRefund(input: RecordClientRefundInput) {
  const amount = round2(Number(input.amount));
  if (isNaN(amount) || amount <= 0) {
    throw new RefundError('Le montant du remboursement doit être supérieur à zéro', 400, 'INVALID_AMOUNT');
  }
  if (!input.reason || input.reason.trim().length < 3) {
    throw new RefundError('Le motif du remboursement est obligatoire (min. 3 caractères)', 400, 'VALIDATION_FAILED');
  }

  return withTransaction(async (tx) => {
    const clRes = await tx.query(
      'SELECT id, name, code, is_default, user_id, email, current_balance FROM clients WHERE id = $1 FOR UPDATE',
      [input.clientId]
    );
    if (clRes.rows.length === 0) {
      throw new RefundError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
    }
    const client = clRes.rows[0];

    if (client.is_default || client.code === 'CLT-COMPTOIR') {
      throw new RefundError(
        'Un remboursement d’avoir ne s’applique pas au client comptoir anonyme. Passez par le retour sur la vente concernée.',
        422,
        'REFUND_FORBIDDEN_FOR_WALKIN'
      );
    }

    const currentBalance = round2(Number(client.current_balance || 0));
    const availableClientCredit = currentBalance < 0 ? round2(Math.abs(currentBalance)) : 0;

    if (availableClientCredit <= 0 || amount > availableClientCredit) {
      throw new RefundError(
        `Le montant demandé (${amount.toLocaleString('fr-FR')} DA) dépasse l’avoir disponible en faveur du client (${availableClientCredit.toLocaleString('fr-FR')} DA).`,
        422,
        'REFUND_EXCEEDS_CLIENT_CREDIT'
      );
    }

    const refundNumber = await nextNumber(tx, 'RMB');
    const rfRes = await tx.query(
      `INSERT INTO client_refunds (
        refund_number, client_id, return_id, amount, method, reference, reason, refund_date, created_by
      ) VALUES ($1, $2, NULL, $3, $4, $5, $6, COALESCE($7, CURRENT_DATE), $8)
      RETURNING *`,
      [
        refundNumber,
        client.id,
        amount,
        input.method,
        input.reference?.trim() || null,
        input.reason.trim(),
        input.refundDate ? new Date(input.refundDate) : null,
        input.userId,
      ]
    );
    const refund = rfRes.rows[0];

    const desc = `Remboursement ${refundNumber} (${METHOD_LABELS[input.method] || input.method}${input.reference ? ' - Réf: ' + input.reference.trim() : ''}) : ${input.reason.trim()}`;

    await recordTransaction(tx, {
      clientId: client.id,
      type: 'REFUND',
      referenceType: 'REFUND',
      referenceId: refund.id,
      debit: amount,
      credit: 0,
      description: desc,
      userId: input.userId,
      transactionDate: input.refundDate ? new Date(input.refundDate) : undefined,
    });

    if (client.user_id) {
      await createNotification(
        {
          userId: client.user_id,
          type: 'REFUND_ISSUED',
          title: `Remboursement effectué : ${refundNumber}`,
          body: `Un remboursement de ${amount.toLocaleString('fr-FR')} DA (${METHOD_LABELS[input.method] || input.method}) a été enregistré sur votre compte.`,
          link: '/portal/me/statement',
          emailRecipient: client.email,
        },
        tx
      );
    }

    await logAudit(
      {
        userId: input.userId,
        action: 'CLIENT_REFUND_RECORDED',
        entityType: 'REFUND',
        entityId: refund.id,
        oldValues: { current_balance: currentBalance },
        newValues: {
          refundNumber,
          clientId: client.id,
          amount,
          method: input.method,
          reference: input.reference?.trim() || null,
          reason: input.reason.trim(),
        },
        description: `Remboursement ${refundNumber} de ${amount} DA (${input.method}) pour ${client.name}`,
        ipAddress: input.ipAddress,
      },
      tx
    );

    return refund;
  });
}

export async function getClientRefunds(clientId: number, page = 1, pageSize = 20) {
  const p = Math.max(1, page);
  const size = Math.min(100, Math.max(1, pageSize));
  const offset = (p - 1) * size;

  const countRes = await query(
    'SELECT COUNT(id)::int AS total FROM client_refunds WHERE client_id = $1',
    [clientId]
  );
  const total = countRes.rows[0]?.total || 0;
  const totalPages = Math.ceil(total / size) || 1;

  const res = await query(
    `SELECT rf.*, u.full_name AS created_by_name, r.return_number
     FROM client_refunds rf
     LEFT JOIN users u ON u.id = rf.created_by
     LEFT JOIN order_returns r ON r.id = rf.return_id
     WHERE rf.client_id = $1
     ORDER BY rf.refund_date DESC, rf.id DESC
     LIMIT $2 OFFSET $3`,
    [clientId, size, offset]
  );

  return {
    refunds: res.rows,
    meta: {
      page: p,
      pageSize: size,
      total,
      totalPages,
    },
  };
}
