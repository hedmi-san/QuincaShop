import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import pg from 'pg';
import { config } from '../config/index.js';
import { query, withTransaction, round2 } from '../db/index.js';
import { nextNumber, peekNextClientCode } from './numbering.service.js';
import { recordTransaction } from './ledger.service.js';
import { createNotification } from './notification.service.js';
import { logAudit } from './audit.service.js';

const CLIENT_DOCS_DIR = path.resolve(config.uploadDir, 'client-docs');
fs.mkdirSync(CLIENT_DOCS_DIR, { recursive: true });

export const uploadClientDocs = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxFileSizeMb * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Format non supporté (${file.mimetype}). Formats acceptés : PDF, JPG, PNG, WebP.`));
    }
  },
});

export class ClientError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'CLIENT_ERROR') {
    super(message);
    this.name = 'ClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function saveClientDocumentFile(
  clientId: number,
  docType: string,
  file: Express.Multer.File,
  txClient?: pg.PoolClient
) {
  const ext = path.extname(file.originalname)?.toLowerCase() || (file.mimetype === 'application/pdf' ? '.pdf' : '.jpg');
  const safeDocType = (docType || 'OTHER').toUpperCase().replace(/[^A-Z0-9_]/g, '');
  const rand = crypto.randomBytes(6).toString('hex');
  const fileName = `client_${clientId}_${safeDocType}_${Date.now()}_${rand}${ext}`;
  const fullPath = path.join(CLIENT_DOCS_DIR, fileName);

  fs.writeFileSync(fullPath, file.buffer);
  const fileUrl = `/uploads/client-docs/${fileName}`;

  const sql = `
    INSERT INTO client_documents (client_id, doc_type, file_url)
    VALUES ($1, $2, $3)
    RETURNING id, client_id, doc_type, file_url, uploaded_at
  `;
  const params = [clientId, safeDocType, fileUrl];

  const res = txClient ? await txClient.query(sql, params) : await query(sql, params);
  return res.rows[0];
}

export type ClientType = 'B2B' | 'INDIVIDUAL';

export async function getClients(params: {
  status?: string;
  search?: string;
  clientType?: string;
  channel?: string;
  debtorsOnly?: boolean;
  page?: number;
  pageSize?: number;
}) {
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 25));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const values: any[] = [];
  let idx = 1;

  if (params.status && params.status !== 'ALL') {
    conditions.push(`c.status = $${idx++}`);
    values.push(params.status.toUpperCase());
  }

  if (params.clientType && params.clientType !== 'ALL') {
    conditions.push(`c.client_type = $${idx++}`);
    values.push(params.clientType.toUpperCase());
  }

  if (params.channel && params.channel !== 'ALL') {
    const ch = params.channel.toUpperCase();
    if (ch === 'ONLINE') {
      conditions.push(`c.user_id IS NOT NULL`);
    } else if (ch === 'OFFLINE') {
      conditions.push(`c.user_id IS NULL AND c.is_default = false`);
    }
  }

  if (params.debtorsOnly) {
    conditions.push(`c.current_balance > 0`);
  }

  if (params.search && params.search.trim()) {
    const term = `%${params.search.trim()}%`;
    conditions.push(
      `(c.name ILIKE $${idx} OR COALESCE(c.code, '') ILIKE $${idx} OR COALESCE(c.contact_person, '') ILIKE $${idx} OR COALESCE(c.phone, '') ILIKE $${idx} OR COALESCE(c.email, '') ILIKE $${idx} OR COALESCE(c.wilaya, '') ILIKE $${idx})`
    );
    values.push(term);
    idx++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRes = await query(`SELECT COUNT(c.id)::int AS total FROM clients c ${whereClause}`, values);
  const total = countRes.rows[0]?.total || 0;
  const totalPages = Math.ceil(total / pageSize) || 1;

  // Status & segment summary counts
  const summaryRes = await query(`
    SELECT
      COUNT(*)::int AS all_count,
      COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_count,
      COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_count,
      COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected_count,
      COUNT(*) FILTER (WHERE status = 'SUSPENDED')::int AS suspended_count,
      COUNT(*) FILTER (WHERE current_balance > 0)::int AS debtors_count,
      COUNT(*) FILTER (WHERE user_id IS NOT NULL)::int AS online_count,
      COUNT(*) FILTER (WHERE user_id IS NULL AND is_default = false)::int AS offline_count,
      COUNT(*) FILTER (WHERE client_type = 'INDIVIDUAL' AND is_default = false)::int AS individual_count,
      COUNT(*) FILTER (WHERE client_type = 'B2B' AND is_default = false)::int AS b2b_count
    FROM clients
  `);
  const counts = summaryRes.rows[0] || {
    all_count: 0,
    pending_count: 0,
    active_count: 0,
    rejected_count: 0,
    suspended_count: 0,
    debtors_count: 0,
    online_count: 0,
    offline_count: 0,
    individual_count: 0,
    b2b_count: 0,
  };

  const sql = `
    SELECT
      c.*,
      u.email AS user_email,
      u.full_name AS user_full_name,
      u.email_verified,
      u.must_change_password AS user_must_change_password,
      u.last_login_at,
      approver.full_name AS approved_by_name,
      COALESCE(
        json_agg(
          json_build_object(
            'id', cd.id,
            'doc_type', cd.doc_type,
            'file_url', cd.file_url,
            'uploaded_at', cd.uploaded_at
          ) ORDER BY cd.uploaded_at DESC
        ) FILTER (WHERE cd.id IS NOT NULL),
        '[]'::json
      ) AS documents
    FROM clients c
    LEFT JOIN users u ON u.id = c.user_id
    LEFT JOIN users approver ON approver.id = c.approved_by
    LEFT JOIN client_documents cd ON cd.client_id = c.id
    ${whereClause}
    GROUP BY c.id, u.email, u.full_name, u.email_verified, u.must_change_password, u.last_login_at, approver.full_name
    ORDER BY
      CASE WHEN c.status = 'PENDING' THEN 0 ELSE 1 END,
      c.is_default ASC,
      c.created_at DESC
    LIMIT $${idx++} OFFSET $${idx++}
  `;

  values.push(pageSize, offset);
  const res = await query(sql, values);

  return {
    clients: res.rows,
    meta: {
      page,
      pageSize,
      total,
      totalPages,
      counts,
    },
  };
}

export async function getClientById(clientId: number) {
  const sql = `
    SELECT
      c.*,
      u.email AS user_email,
      u.full_name AS user_full_name,
      u.email_verified,
      u.must_change_password AS user_must_change_password,
      u.last_login_at,
      approver.full_name AS approved_by_name,
      COALESCE((
        SELECT SUM(o.total_ttc)
        FROM orders o
        WHERE o.client_id = c.id
          AND o.payment_method = 'ON_CREDIT'
          AND o.status IN ('PENDING','CONFIRMED','PREPARING','READY')
      ), 0)::float AS pending_credit_exposure,
      COALESCE(
        json_agg(
          json_build_object(
            'id', cd.id,
            'doc_type', cd.doc_type,
            'file_url', cd.file_url,
            'uploaded_at', cd.uploaded_at
          ) ORDER BY cd.uploaded_at DESC
        ) FILTER (WHERE cd.id IS NOT NULL),
        '[]'::json
      ) AS documents
    FROM clients c
    LEFT JOIN users u ON u.id = c.user_id
    LEFT JOIN users approver ON approver.id = c.approved_by
    LEFT JOIN client_documents cd ON cd.client_id = c.id
    WHERE c.id = $1
    GROUP BY c.id, u.email, u.full_name, u.email_verified, u.must_change_password, u.last_login_at, approver.full_name
  `;

  const res = await query(sql, [clientId]);
  if (res.rows.length === 0) {
    throw new ClientError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
  }
  return res.rows[0];
}

export async function approveClient(
  clientId: number,
  options: { code?: string; creditLimit?: number },
  adminUserId: number,
  ipAddress?: string
) {
  return withTransaction(async (tx) => {
    const curRes = await tx.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [clientId]);
    if (curRes.rows.length === 0) {
      throw new ClientError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
    }

    const client = curRes.rows[0];
    let assignedCode = options.code?.trim() || client.code;

    if (!assignedCode) {
      assignedCode = await nextNumber(tx, 'CLT', 0);
    } else {
      // Check uniqueness if custom code provided
      const dupRes = await tx.query(
        'SELECT id FROM clients WHERE code = $1 AND id <> $2',
        [assignedCode, clientId]
      );
      if (dupRes.rows.length > 0) {
        throw new ClientError(`Le code client ${assignedCode} est déjà attribué`, 409, 'CODE_ALREADY_EXISTS');
      }
      // If custom code follows CLT-XXXX pattern, advance sequence if needed
      const match = /^CLT-(\d+)$/.exec(assignedCode);
      if (match) {
        const num = parseInt(match[1], 10);
        await tx.query(
          `INSERT INTO sequences (key, year, last_value) VALUES ('CLT', 0, $1)
           ON CONFLICT (key, year) DO UPDATE SET last_value = GREATEST(sequences.last_value, $1)`,
          [num]
        );
      }
    }

    const creditLimit =
      options.creditLimit !== undefined
        ? Math.max(0, Number(options.creditLimit))
        : Number(client.credit_limit || 0);

    const updRes = await tx.query(
      `UPDATE clients
       SET code = $1,
           status = 'ACTIVE',
           status_reason = NULL,
           credit_limit = $2,
           approved_by = $3,
           approved_at = NOW(),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [assignedCode, creditLimit, adminUserId, clientId]
    );
    const updatedClient = updRes.rows[0];

    // Send notification & simulated email to client user
    let notification = null;
    if (client.user_id) {
      notification = await createNotification(
        {
          userId: client.user_id,
          type: 'ACCOUNT_APPROVED',
          title: `Votre compte professionnel est activé (${assignedCode})`,
          body: `Félicitations ! Votre dossier pour "${client.name}" a été approuvé. Code client : ${assignedCode}. Plafond de crédit autorisé : ${creditLimit.toLocaleString('fr-FR')} DZD. Vous avez désormais un accès immédiat aux tarifs grossistes et à la commande en ligne.`,
          link: '/',
          emailRecipient: client.email,
        },
        tx
      );
    }

    await logAudit(
      {
        userId: adminUserId,
        action: 'CLIENT_APPROVED',
        entityType: 'CLIENT',
        entityId: clientId,
        oldValues: { status: client.status, code: client.code, credit_limit: client.credit_limit },
        newValues: { status: 'ACTIVE', code: assignedCode, credit_limit: creditLimit },
        description: `Approbation du client ${client.name} avec le code ${assignedCode} et plafond ${creditLimit} DZD`,
        ipAddress,
      },
      tx
    );

    return {
      client: updatedClient,
      notification,
    };
  });
}

export async function rejectClient(
  clientId: number,
  reason: string,
  adminUserId: number,
  ipAddress?: string
) {
  if (!reason || !reason.trim()) {
    throw new ClientError('Le motif du rejet est obligatoire', 400, 'VALIDATION_FAILED');
  }

  return withTransaction(async (tx) => {
    const curRes = await tx.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [clientId]);
    if (curRes.rows.length === 0) {
      throw new ClientError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
    }

    const client = curRes.rows[0];

    const updRes = await tx.query(
      `UPDATE clients
       SET status = 'REJECTED',
           status_reason = $1,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [reason.trim(), clientId]
    );
    const updatedClient = updRes.rows[0];

    if (client.user_id) {
      await createNotification(
        {
          userId: client.user_id,
          type: 'ACCOUNT_REJECTED',
          title: 'Mise à jour concernant votre demande de compte B2B',
          body: `Votre demande d'agrément pour "${client.name}" n'a pas pu être validée. Motif : ${reason.trim()}`,
          link: '/portal/pending',
          emailRecipient: client.email,
        },
        tx
      );
    }

    await logAudit(
      {
        userId: adminUserId,
        action: 'CLIENT_REJECTED',
        entityType: 'CLIENT',
        entityId: clientId,
        oldValues: { status: client.status },
        newValues: { status: 'REJECTED', status_reason: reason.trim() },
        description: `Rejet du dossier client ${client.name}. Motif : ${reason.trim()}`,
        ipAddress,
      },
      tx
    );

    return updatedClient;
  });
}

export async function suspendClient(
  clientId: number,
  reason: string,
  adminUserId: number,
  ipAddress?: string
) {
  if (!reason || !reason.trim()) {
    throw new ClientError('Le motif de suspension est obligatoire', 400, 'VALIDATION_FAILED');
  }

  return withTransaction(async (tx) => {
    const curRes = await tx.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [clientId]);
    if (curRes.rows.length === 0) {
      throw new ClientError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
    }

    const client = curRes.rows[0];

    const updRes = await tx.query(
      `UPDATE clients
       SET status = 'SUSPENDED',
           status_reason = $1,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [reason.trim(), clientId]
    );

    if (client.user_id) {
      await createNotification(
        {
          userId: client.user_id,
          type: 'ACCOUNT_SUSPENDED',
          title: 'Compte professionnel temporairement suspendu',
          body: `Votre compte "${client.name}" a été suspendu. Motif : ${reason.trim()}`,
          link: '/portal/pending',
          emailRecipient: client.email,
        },
        tx
      );
    }

    await logAudit(
      {
        userId: adminUserId,
        action: 'CLIENT_SUSPENDED',
        entityType: 'CLIENT',
        entityId: clientId,
        oldValues: { status: client.status },
        newValues: { status: 'SUSPENDED', status_reason: reason.trim() },
        description: `Suspension du client ${client.name}. Motif : ${reason.trim()}`,
        ipAddress,
      },
      tx
    );

    return updRes.rows[0];
  });
}

export async function reactivateClient(
  clientId: number,
  adminUserId: number,
  ipAddress?: string
) {
  return withTransaction(async (tx) => {
    const curRes = await tx.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [clientId]);
    if (curRes.rows.length === 0) {
      throw new ClientError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
    }

    const client = curRes.rows[0];
    const assignedCode = client.code || (await nextNumber(tx, 'CLT', 0));

    const updRes = await tx.query(
      `UPDATE clients
       SET code = $1,
           status = 'ACTIVE',
           status_reason = NULL,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [assignedCode, clientId]
    );

    if (client.user_id) {
      await createNotification(
        {
          userId: client.user_id,
          type: 'ACCOUNT_REACTIVATED',
          title: 'Votre compte professionnel a été réactivé',
          body: `Votre compte "${client.name}" (${assignedCode}) est de nouveau actif.`,
          link: '/',
          emailRecipient: client.email,
        },
        tx
      );
    }

    await logAudit(
      {
        userId: adminUserId,
        action: 'CLIENT_REACTIVATED',
        entityType: 'CLIENT',
        entityId: clientId,
        oldValues: { status: client.status },
        newValues: { status: 'ACTIVE', code: assignedCode },
        description: `Réactivation du client ${client.name} (${assignedCode})`,
        ipAddress,
      },
      tx
    );

    return updRes.rows[0];
  });
}

export async function createManualClient(
  data: {
    name: string;
    clientType?: ClientType;
    contactPerson?: string;
    phone?: string;
    email?: string;
    address?: string;
    wilaya?: string;
    rc?: string;
    nif?: string;
    art?: string;
    nis?: string;
    activite?: string;
    creditLimit?: number;
    openingBalance?: number;
  },
  staffUserId: number,
  ipAddress?: string
) {
  const clientType: ClientType = data.clientType === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'B2B';
  const creditLimit = Math.max(0, round2(Number(data.creditLimit || 0)));
  const openingBalance = round2(Number(data.openingBalance || 0));

  return withTransaction(async (tx) => {
    const code = await nextNumber(tx, 'CLT', 0);
    const res = await tx.query(
      `INSERT INTO clients (
        code, name, client_type, contact_person, phone, email, address, wilaya,
        rc, nif, art, nis, activite, status, approved_by, approved_at,
        credit_limit, opening_balance, current_balance
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'ACTIVE', $14, NOW(), $15, $16, 0)
      RETURNING *`,
      [
        code,
        data.name.trim(),
        clientType,
        data.contactPerson?.trim() || null,
        data.phone?.trim() || null,
        data.email?.trim() || null,
        data.address?.trim() || null,
        data.wilaya?.trim() || null,
        clientType === 'B2B' ? (data.rc?.trim() || null) : null,
        clientType === 'B2B' ? (data.nif?.trim() || null) : null,
        clientType === 'B2B' ? (data.art?.trim() || null) : null,
        clientType === 'B2B' ? (data.nis?.trim() || null) : null,
        clientType === 'B2B' ? (data.activite?.trim() || null) : null,
        staffUserId,
        creditLimit,
        openingBalance,
      ]
    );

    let newClient = res.rows[0];

    if (openingBalance !== 0) {
      await recordTransaction(tx, {
        clientId: newClient.id,
        type: 'ADJUSTMENT',
        referenceType: 'OPENING_BALANCE',
        referenceId: newClient.id,
        debit: openingBalance > 0 ? openingBalance : 0,
        credit: openingBalance < 0 ? Math.abs(openingBalance) : 0,
        description:
          openingBalance > 0
            ? "Solde d'ouverture (dette antérieure)"
            : "Solde d'ouverture (avoir antérieur)",
        userId: staffUserId,
      });

      const refreshed = await tx.query('SELECT * FROM clients WHERE id = $1', [newClient.id]);
      newClient = refreshed.rows[0];
    }

    await logAudit(
      {
        userId: staffUserId,
        action: 'CLIENT_CREATED_MANUAL',
        entityType: 'CLIENT',
        entityId: newClient.id,
        newValues: {
          code,
          name: newClient.name,
          clientType,
          creditLimit,
          openingBalance,
          status: 'ACTIVE',
        },
        description: `Création manuelle du client ${newClient.name} (${code}, ${clientType})`,
        ipAddress,
      },
      tx
    );

    return newClient;
  });
}

export async function updateClient(
  clientId: number,
  data: {
    name?: string;
    clientType?: ClientType;
    contactPerson?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    wilaya?: string | null;
    rc?: string | null;
    nif?: string | null;
    art?: string | null;
    nis?: string | null;
    activite?: string | null;
    creditLimit?: number;
  },
  staffUserId: number,
  ipAddress?: string
) {
  return withTransaction(async (tx) => {
    const curRes = await tx.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [clientId]);
    if (curRes.rows.length === 0) {
      throw new ClientError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
    }
    const existing = curRes.rows[0];

    if (existing.is_default && data.creditLimit !== undefined && Number(data.creditLimit) > 0) {
      throw new ClientError(
        'Le client comptoir anonyme ne peut pas disposer d’un plafond de crédit.',
        422,
        'CREDIT_FORBIDDEN_FOR_WALKIN'
      );
    }

    const nextName = data.name !== undefined ? data.name.trim() : existing.name;
    const nextType: ClientType =
      data.clientType !== undefined
        ? data.clientType
        : ((existing.client_type as ClientType) || 'B2B');
    const nextCreditLimit =
      data.creditLimit !== undefined
        ? Math.max(0, round2(Number(data.creditLimit)))
        : Number(existing.credit_limit || 0);

    const normalizeOpt = (incoming: string | null | undefined, fallback: string | null) => {
      if (incoming === undefined) return fallback;
      if (incoming === null) return null;
      const trimmed = incoming.trim();
      return trimmed.length > 0 ? trimmed : null;
    };

    const updRes = await tx.query(
      `UPDATE clients
       SET name = $1,
           client_type = $2,
           contact_person = $3,
           phone = $4,
           email = $5,
           address = $6,
           wilaya = $7,
           rc = $8,
           nif = $9,
           art = $10,
           nis = $11,
           activite = $12,
           credit_limit = $13,
           updated_at = NOW()
       WHERE id = $14
       RETURNING *`,
      [
        nextName,
        nextType,
        normalizeOpt(data.contactPerson, existing.contact_person),
        normalizeOpt(data.phone, existing.phone),
        normalizeOpt(data.email, existing.email),
        normalizeOpt(data.address, existing.address),
        normalizeOpt(data.wilaya, existing.wilaya),
        normalizeOpt(data.rc, existing.rc),
        normalizeOpt(data.nif, existing.nif),
        normalizeOpt(data.art, existing.art),
        normalizeOpt(data.nis, existing.nis),
        normalizeOpt(data.activite, existing.activite),
        nextCreditLimit,
        clientId,
      ]
    );
    const updated = updRes.rows[0];

    await logAudit(
      {
        userId: staffUserId,
        action: 'CLIENT_UPDATED',
        entityType: 'CLIENT',
        entityId: clientId,
        oldValues: {
          name: existing.name,
          client_type: existing.client_type,
          phone: existing.phone,
          email: existing.email,
          credit_limit: Number(existing.credit_limit || 0),
        },
        newValues: {
          name: updated.name,
          client_type: updated.client_type,
          phone: updated.phone,
          email: updated.email,
          credit_limit: Number(updated.credit_limit || 0),
        },
        description: `Mise à jour de la fiche client ${updated.name} (${updated.code || '#' + clientId})`,
        ipAddress,
      },
      tx
    );

    return updated;
  });
}

/**
 * Generates a single-use 72-hour copyable activation link allowing an offline client
 * to choose a password and access the online portal with their existing history and balance.
 */
export async function activateClientOnline(
  clientId: number,
  emailInput: string,
  staffUserId: number,
  ipAddress?: string
) {
  const email = emailInput.trim().toLowerCase();
  if (!email) {
    throw new ClientError('Une adresse email valide est obligatoire', 400, 'VALIDATION_FAILED');
  }

  return withTransaction(async (tx) => {
    const clRes = await tx.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [clientId]);
    if (clRes.rows.length === 0) {
      throw new ClientError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
    }
    const client = clRes.rows[0];

    if (client.is_default || client.code === 'CLT-COMPTOIR') {
      throw new ClientError(
        'Le client comptoir anonyme ne peut pas disposer d’un compte en ligne.',
        422,
        'ONLINE_ACTIVATION_FORBIDDEN'
      );
    }

    if (client.status !== 'ACTIVE') {
      throw new ClientError(
        'Seul un client actif peut recevoir un accès au portail en ligne.',
        422,
        'CLIENT_NOT_ACTIVE'
      );
    }

    let targetUserId: number;

    if (client.user_id) {
      const uRes = await tx.query(
        'SELECT id, email, must_change_password, last_login_at FROM users WHERE id = $1 FOR UPDATE',
        [client.user_id]
      );
      const existingUser = uRes.rows[0];
      if (!existingUser || !existingUser.must_change_password || existingUser.last_login_at) {
        throw new ClientError(
          'Ce client dispose déjà d’un compte en ligne activé.',
          409,
          'ALREADY_HAS_ONLINE_ACCOUNT'
        );
      }

      // Allow updating email and regenerating the activation link before client sets password
      if (existingUser.email.toLowerCase() !== email) {
        const dup = await tx.query('SELECT id FROM users WHERE email = $1 AND id <> $2', [
          email,
          existingUser.id,
        ]);
        if (dup.rows.length > 0) {
          throw new ClientError(
            'Cette adresse email est déjà utilisée par un autre compte.',
            409,
            'EMAIL_ALREADY_EXISTS'
          );
        }
        await tx.query('UPDATE users SET email = $1, updated_at = NOW() WHERE id = $2', [
          email,
          existingUser.id,
        ]);
        await tx.query('UPDATE clients SET email = $1, updated_at = NOW() WHERE id = $2', [
          email,
          client.id,
        ]);
      }

      await tx.query(
        `UPDATE email_tokens
         SET used_at = NOW()
         WHERE user_id = $1 AND purpose = 'ACTIVATE_ACCOUNT' AND used_at IS NULL`,
        [existingUser.id]
      );
      targetUserId = existingUser.id;
    } else {
      const dup = await tx.query('SELECT id FROM users WHERE email = $1', [email]);
      if (dup.rows.length > 0) {
        throw new ClientError(
          'Cette adresse email est déjà utilisée par un autre compte.',
          409,
          'EMAIL_ALREADY_EXISTS'
        );
      }

      const roleRes = await tx.query("SELECT id FROM roles WHERE name = 'CLIENT'");
      if (roleRes.rows.length === 0) {
        throw new ClientError('Rôle CLIENT non configuré', 500, 'INTERNAL_SERVER_ERROR');
      }
      const roleId = roleRes.rows[0].id;

      const randomPlaceholder = crypto.randomBytes(32).toString('hex');
      const placeholderHash = await bcrypt.hash(randomPlaceholder, 10);

      const userRes = await tx.query(
        `INSERT INTO users (
          email, password_hash, full_name, phone, role_id,
          email_verified, must_change_password, active
        ) VALUES ($1, $2, $3, $4, $5, true, true, true)
        RETURNING id`,
        [
          email,
          placeholderHash,
          client.contact_person || client.name,
          client.phone || null,
          roleId,
        ]
      );
      targetUserId = userRes.rows[0].id;

      await tx.query(
        `UPDATE clients
         SET user_id = $1,
             email = $2,
             updated_at = NOW()
         WHERE id = $3`,
        [targetUserId, email, client.id]
      );
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const tokenRes = await tx.query(
      `INSERT INTO email_tokens (user_id, purpose, token_hash, expires_at)
       VALUES ($1, 'ACTIVATE_ACCOUNT', $2, NOW() + INTERVAL '72 HOURS')
       RETURNING expires_at`,
      [targetUserId, tokenHash]
    );
    const expiresAt = tokenRes.rows[0].expires_at;
    const activationPath = `/activate-account?token=${rawToken}`;
    const activationUrl = `${config.frontendUrl.replace(/\/+$/, '')}${activationPath}`;

    await logAudit(
      {
        userId: staffUserId,
        action: 'CLIENT_ONLINE_ACTIVATION_GENERATED',
        entityType: 'CLIENT',
        entityId: client.id,
        newValues: { userId: targetUserId, email, expiresAt },
        description: `Génération d’un lien d’activation en ligne pour ${client.name} (${client.code || '#' + client.id})`,
        ipAddress,
      },
      tx
    );

    return {
      clientId: client.id,
      userId: targetUserId,
      email,
      token: rawToken,
      activationPath,
      activationUrl,
      expiresAt,
    };
  });
}

function normalizePhoneDigits(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('213') && digits.length >= 12) {
    return digits.slice(-9);
  }
  if (digits.startsWith('0') && digits.length >= 9) {
    return digits.slice(-9);
  }
  return digits;
}

/**
 * Finds active offline clients (user_id IS NULL) that look like duplicates of a PENDING self-registration.
 */
export async function findPotentialOfflineMatches(pendingClientId: number) {
  const srcRes = await query('SELECT * FROM clients WHERE id = $1', [pendingClientId]);
  if (srcRes.rows.length === 0) {
    throw new ClientError('Client introuvable', 404, 'ENTITY_NOT_FOUND');
  }
  const src = srcRes.rows[0];

  const srcPhoneNorm = normalizePhoneDigits(src.phone);
  const srcEmail = (src.email || '').trim().toLowerCase();
  const srcNif = (src.nif || '').trim();
  const srcRc = (src.rc || '').trim();
  const srcName = (src.name || '').trim();

  const candidatesRes = await query(
    `SELECT
       id, code, name, client_type, contact_person, phone, email, wilaya,
       rc, nif, art, nis, status, credit_limit, current_balance, created_at,
       similarity(LOWER(name), LOWER($2)) AS name_sim
     FROM clients
     WHERE user_id IS NULL
       AND is_default = false
       AND id <> $1
       AND status IN ('ACTIVE', 'SUSPENDED')
     ORDER BY name_sim DESC, created_at DESC`,
    [pendingClientId, srcName]
  );

  const matches: any[] = [];
  for (const cand of candidatesRes.rows) {
    const reasons: string[] = [];
    const candPhoneNorm = normalizePhoneDigits(cand.phone);

    if (srcPhoneNorm.length >= 7 && candPhoneNorm && srcPhoneNorm === candPhoneNorm) {
      reasons.push('Téléphone identique');
    }
    if (srcEmail && cand.email && srcEmail === cand.email.trim().toLowerCase()) {
      reasons.push('Email identique');
    }
    if (srcNif && cand.nif && srcNif === cand.nif.trim()) {
      reasons.push('NIF identique');
    }
    if (srcRc && cand.rc && srcRc === cand.rc.trim()) {
      reasons.push('RC identique');
    }
    if (Number(cand.name_sim || 0) >= 0.35) {
      reasons.push('Nom similaire');
    }

    if (reasons.length > 0) {
      matches.push({
        ...cand,
        current_balance: Number(cand.current_balance || 0),
        credit_limit: Number(cand.credit_limit || 0),
        matchReasons: reasons,
      });
    }
  }

  matches.sort((a, b) => b.matchReasons.length - a.matchReasons.length || Number(b.name_sim) - Number(a.name_sim));
  return matches.slice(0, 10);
}

/**
 * Links a PENDING self-registered user account onto an existing offline client (user_id IS NULL),
 * transferring uploaded documents and preserving all historical orders, factures, and balance.
 */
export async function linkPendingClientToExisting(
  pendingClientId: number,
  targetClientId: number,
  options: { mergeMissingFields?: boolean; creditLimit?: number },
  adminUserId: number,
  ipAddress?: string
) {
  if (pendingClientId === targetClientId) {
    throw new ClientError('Les deux fiches clients doivent être distinctes', 400, 'VALIDATION_FAILED');
  }

  return withTransaction(async (tx) => {
    // Lock both rows in deterministic ID order to avoid deadlocks
    const ids = [pendingClientId, targetClientId].sort((a, b) => a - b);
    const lockRes = await tx.query(
      'SELECT * FROM clients WHERE id = ANY($1) ORDER BY id FOR UPDATE',
      [ids]
    );

    const source = lockRes.rows.find((r) => r.id === pendingClientId);
    const target = lockRes.rows.find((r) => r.id === targetClientId);

    if (!source) {
      throw new ClientError('Demande client en attente introuvable', 404, 'ENTITY_NOT_FOUND');
    }
    if (!target) {
      throw new ClientError('Fiche client cible introuvable', 404, 'ENTITY_NOT_FOUND');
    }

    if (source.status !== 'PENDING' || !source.user_id) {
      throw new ClientError(
        'Seule une demande en attente issue d’une inscription en ligne peut être liée à une fiche existante.',
        422,
        'INVALID_SOURCE_CLIENT'
      );
    }
    if (target.is_default || target.code === 'CLT-COMPTOIR') {
      throw new ClientError(
        'Impossible de lier un compte en ligne au client comptoir anonyme.',
        422,
        'INVALID_TARGET_CLIENT'
      );
    }
    if (target.user_id) {
      throw new ClientError(
        'La fiche client cible possède déjà un compte en ligne associé.',
        409,
        'TARGET_ALREADY_HAS_USER'
      );
    }

    // Safety check: ensure source pending row has no business history before deletion
    const histRes = await tx.query(
      `SELECT
        (SELECT COUNT(*)::int FROM orders WHERE client_id = $1) AS orders_cnt,
        (SELECT COUNT(*)::int FROM factures WHERE client_id = $1) AS factures_cnt,
        (SELECT COUNT(*)::int FROM client_transactions WHERE client_id = $1) AS tx_cnt,
        (SELECT COUNT(*)::int FROM client_payments WHERE client_id = $1) AS pay_cnt`,
      [source.id]
    );
    const h = histRes.rows[0];
    if (h.orders_cnt > 0 || h.factures_cnt > 0 || h.tx_cnt > 0 || h.pay_cnt > 0) {
      throw new ClientError(
        'La demande source comporte déjà des opérations et ne peut pas être fusionnée automatiquement.',
        409,
        'SOURCE_HAS_HISTORY'
      );
    }

    const userIdToTransfer = source.user_id;
    const assignedCode = target.code || (await nextNumber(tx, 'CLT', 0));
    const mergeMissing = options.mergeMissingFields !== false;

    // Move uploaded documents & cart items to target
    await tx.query('UPDATE client_documents SET client_id = $1 WHERE client_id = $2', [
      target.id,
      source.id,
    ]);
    await tx.query('DELETE FROM cart_items WHERE client_id = $1', [source.id]);

    // Release UNIQUE(user_id) from source before attaching to target
    await tx.query('UPDATE clients SET user_id = NULL WHERE id = $1', [source.id]);

    const nextCreditLimit =
      options.creditLimit !== undefined
        ? Math.max(0, round2(Number(options.creditLimit)))
        : Number(target.credit_limit || 0);

    const pickField = (targetVal: any, sourceVal: any) => {
      if (targetVal && String(targetVal).trim() !== '') return targetVal;
      return mergeMissing ? sourceVal || null : targetVal || null;
    };

    const updRes = await tx.query(
      `UPDATE clients
       SET user_id = $1,
           code = $2,
           status = 'ACTIVE',
           status_reason = NULL,
           contact_person = $3,
           phone = $4,
           email = $5,
           address = $6,
           wilaya = $7,
           rc = $8,
           nif = $9,
           art = $10,
           nis = $11,
           activite = $12,
           credit_limit = $13,
           approved_by = COALESCE(approved_by, $14),
           approved_at = COALESCE(approved_at, NOW()),
           updated_at = NOW()
       WHERE id = $15
       RETURNING *`,
      [
        userIdToTransfer,
        assignedCode,
        pickField(target.contact_person, source.contact_person),
        pickField(target.phone, source.phone),
        pickField(target.email, source.email),
        pickField(target.address, source.address),
        pickField(target.wilaya, source.wilaya),
        pickField(target.rc, source.rc),
        pickField(target.nif, source.nif),
        pickField(target.art, source.art),
        pickField(target.nis, source.nis),
        pickField(target.activite, source.activite),
        nextCreditLimit,
        adminUserId,
        target.id,
      ]
    );
    const updatedTarget = updRes.rows[0];

    // Remove the empty pending shell row
    await tx.query('DELETE FROM clients WHERE id = $1', [source.id]);

    // Ensure linked user is verified & active
    await tx.query('UPDATE users SET email_verified = true, active = true, updated_at = NOW() WHERE id = $1', [
      userIdToTransfer,
    ]);

    await createNotification(
      {
        userId: userIdToTransfer,
        type: 'ACCOUNT_APPROVED',
        title: `Votre accès en ligne est relié à votre compte (${assignedCode})`,
        body: `Votre inscription en ligne a été reliée à votre fiche existante "${updatedTarget.name}" (${assignedCode}). Vous retrouvez dès maintenant votre historique complet, vos factures et votre solde.`,
        link: '/',
        emailRecipient: updatedTarget.email,
      },
      tx
    );

    await logAudit(
      {
        userId: adminUserId,
        action: 'CLIENT_LINKED_EXISTING',
        entityType: 'CLIENT',
        entityId: updatedTarget.id,
        oldValues: {
          pendingClientId: source.id,
          pendingName: source.name,
          targetUserId: null,
        },
        newValues: {
          targetClientId: updatedTarget.id,
          code: assignedCode,
          linkedUserId: userIdToTransfer,
          creditLimit: nextCreditLimit,
        },
        description: `Liaison de l’inscription en ligne "${source.name}" à la fiche client existante "${updatedTarget.name}" (${assignedCode})`,
        ipAddress,
      },
      tx
    );

    return updatedTarget;
  });
}

export { peekNextClientCode };

