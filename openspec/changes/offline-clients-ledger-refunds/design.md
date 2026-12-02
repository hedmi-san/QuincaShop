## Context

QuincaShop is a single-store B2B/B2C hardware & industrial tools Mini-ERP and storefront (PostgreSQL 15+, Express/TypeScript backend, Vue 3/Pinia frontend).

Currently:
- `clients.user_id` is nullable and `POST /admin/clients` (`createManualClient`) exists in the backend, yet the admin UI has no way to create or edit offline clients, no way to distinguish `B2B` merchants from `INDIVIDUAL` clients without fiscal IDs, and no way to upgrade an offline client to an online login or merge a duplicate self-registration.
- `client_transactions` is an append-only sub-ledger (`INVOICE`, `PAYMENT`, `CREDIT_NOTE`, `REFUND`, `ADJUSTMENT`), but `REFUND` and `ADJUSTMENT` have no endpoints or UI, and `stock_movements.movement_type = 'RETURN'` is unused.
- Two accounting bugs exist in the current ledger logic:
  1. POS credit sales debit the ledger in `admin-pos.routes.ts` AND debit it a second time in `facture.service.ts` whenever an official `FACTURE` is issued.
  2. Non-POS `ON_CREDIT` orders are never debited upon delivery (`order.service.ts`), allowing clients to accumulate delivered unpaid debt without consuming their balance unless a `FACTURE` is explicitly generated.

## Goals / Non-Goals

**Goals:**
- Support real-life offline clients (`B2B` and `INDIVIDUAL`) seamlessly alongside online clients under one unified `clients` record so any client can buy both online and in-shop under one shared balance, credit limit, and history.
- Enable staff (`ADMIN` and `ACCOUNTANT`) to create and edit clients (including credit limits and opening balances) from both a unified Clients Directory and quick-create inside POS.
- Enable offline clients to gain online portal access via a staff-generated copyable activation link, AND prevent duplicates by letting `ADMIN` link a `PENDING` self-registration to an existing offline client.
- Fix ledger accounting by making **delivery / counter handoff** the single source of truth for debiting receivables, guarded by effective credit exposure (delivered debt + open undelivered credit orders).
- Support full debt lifecycle: partial payments (acompte) at POS, repayments (versements) with explicit order allocations, manual ledger adjustments, full/partial merchandise returns (with restock vs. defective handling), and cash/check/transfer refunds (for both named clients and walk-ins).
- Reconcile returns and refunds accurately in dashboard KPIs and P&L reports.

**Non-Goals:**
- Multi-store / multi-warehouse inventory transfers or automated supplier RMA workflows.
- Online payment gateways (CIB / Edahabia) or automated email/SMS delivery infrastructure (the activation flow uses a copyable link that staff can share directly via WhatsApp, SMS, or email).
- Rewriting historical voided invoices or altering the append-only database triggers on `client_transactions` and `stock_movements`.

## Decisions

### 1. Database Schema Extension (`002_offline_clients_returns_refunds.sql`)
- **`clients.client_type`**: Add `VARCHAR(12) NOT NULL DEFAULT 'B2B' CHECK (client_type IN ('B2B', 'INDIVIDUAL'))`. Existing rows default safely to `'B2B'`. Anonymous walk-in remains identified by `is_default = true` (`CLT-COMPTOIR`).
- **`email_tokens.purpose`**: Extend CHECK constraint to `('VERIFY_EMAIL', 'RESET_PASSWORD', 'ACTIVATE_ACCOUNT')` so online activation reuses the existing SHA-256 hashed single-use token mechanism.
- **`order_returns` & `order_return_items`**:
  - `order_returns`: `id`, `return_number VARCHAR(30) UNIQUE` (`RET-YYYY-XXXX`), `order_id REFERENCES orders(id)`, `client_id REFERENCES clients(id)`, `settlement_mode VARCHAR(15) CHECK (settlement_mode IN ('CREDIT_NOTE', 'REFUND'))`, `total_ht`, `total_tva`, `total_ttc`, `reason TEXT NOT NULL`, `created_by REFERENCES users(id)`, `created_at`.
  - `order_return_items`: `id`, `return_id REFERENCES order_returns(id) ON DELETE CASCADE`, `order_item_id REFERENCES order_items(id)`, `product_id REFERENCES products(id)`, `quantity INTEGER CHECK (quantity > 0)`, `unit_price NUMERIC(14,2)`, `purchase_price_snapshot NUMERIC(14,2)`, `tva NUMERIC(5,2)`, `restock BOOLEAN NOT NULL DEFAULT TRUE`, `condition VARCHAR(15) CHECK (condition IN ('GOOD', 'DEFECTIVE'))`.
  - *Rationale*: Storing per-`order_item_id` return rows prevents returning more than purchased across multiple partial returns and preserves exact `purchase_price_snapshot` for P&L COGS reversal.
- **`client_refunds`**:
  - `id`, `refund_number VARCHAR(30) UNIQUE` (`RMB-YYYY-XXXX`), `client_id REFERENCES clients(id)`, `return_id INTEGER REFERENCES order_returns(id)`, `amount NUMERIC(14,2) CHECK (amount > 0)`, `method VARCHAR(10) CHECK (method IN ('CASH', 'CHECK', 'TRANSFER'))`, `reference TEXT`, `reason TEXT NOT NULL`, `refund_date DATE DEFAULT CURRENT_DATE`, `created_by REFERENCES users(id)`, `created_at`.
  - *Alternative considered*: Recording negative amounts in `client_payments`. Rejected because `client_payments.amount` has `CHECK (amount > 0)` and separating cash-out (`client_refunds`) from cash-in (`client_payments`) makes cashbox auditing and reporting unambiguous.
- **Sequences**: Extend `SequenceKey` in `numbering.service.ts` with `'RET'` and `'RMB'`.

### 2. Single-Source-of-Truth Delivery Debt Rule
- **At handoff (`DELIVERED`)**:
  - **POS (`POST /admin/pos/sale`)**: Creates the order as `DELIVERED`, deducts physical stock, and for every non-default client posts `[DEBIT] INVOICE` for `total_ttc` (`referenceType: 'ORDER'`). If `amountPaid > 0`, it also inserts `client_payments`, `payment_allocations`, and posts `[CREDIT] PAYMENT` for `amountPaid`. Net balance delta is `+(total_ttc - amountPaid)`.
  - **Admin Order Delivery (`PATCH /admin/orders/:id/status` → `DELIVERED`)**: Accepts optional `amountPaid`, `paymentMethod`, and `paymentReference`. Deducts stock and posts `[DEBIT] INVOICE` for `total_ttc` (`referenceType: 'ORDER'`). If `amountPaid > 0`, posts the `PAYMENT` credit atomically in the same DB transaction.
- **At Facture (`facture.service.ts`)**:
  - `createFactureFromOrder` checks whether an `INVOICE` ledger entry already exists for `reference_type = 'ORDER' AND reference_id = order.id`. Since delivered/POS orders are already debited, it does **not** re-debit `total_ttc`.
  - `voidFacture` voids the fiscal document (`status = 'VOIDED'`) without posting a `CREDIT_NOTE` that would erroneously wipe out delivered goods debt. Goods returns are handled exclusively through `order_returns`.
- **Effective Credit Exposure Guard**:
  - Helper `getClientEffectiveExposure(tx, clientId)` computes:
    `current_balance + COALESCE(SUM(orders.total_ttc) WHERE client_id = $1 AND payment_method = 'ON_CREDIT' AND status IN ('PENDING','CONFIRMED','PREPARING','READY'), 0)`
  - Checked in `placeOrder`, `POST /admin/orders`, and `POST /admin/pos/sale` (where the new exposure added at POS is `total_ttc - amountPaid`).

### 3. Online Activation & Duplicate Merge Flow
- **Staff-initiated activation (`POST /admin/clients/:id/activate-online`)**:
  - Allowed for `ADMIN` and `ACCOUNTANT` on any `ACTIVE`, non-default client where `user_id IS NULL`.
  - Validates unique email in `users`. Creates `users` row (`role = CLIENT`, random unguessable placeholder `password_hash`, `email_verified = true`, `must_change_password = true`), updates `clients.user_id` and `clients.email`, inserts hashed 72-hour `ACTIVATE_ACCOUNT` token in `email_tokens`, and returns `{ activationUrl, expiresAt }`.
  - Re-generating a link for a client whose user still has `must_change_password = true` invalidates previous unused `ACTIVATE_ACCOUNT` tokens and issues a fresh link.
  - Public endpoint `POST /auth/activate-account` (`{ token, password }`) verifies token, sets bcrypt hash, sets `must_change_password = false`, marks token used, and returns success (or session) via a new `/activate-account` Vue page.
- **Duplicate merge (`GET /admin/clients/:id/matches` + `POST /admin/clients/:id/link-existing`)**:
  - When reviewing a `PENDING` client with `user_id IS NOT NULL`, `GET /admin/clients/:id/matches` queries offline clients (`user_id IS NULL AND is_default = false`) matching normalized phone, email, NIF, RC, or `pg_trgm` similarity on `name`.
  - `POST /admin/clients/:id/link-existing` (`{ targetClientId, mergeMissingFields?: boolean }`, `ADMIN`-only to match approval guard) runs in one transaction: verifies target has `user_id IS NULL` and source `PENDING` client has zero orders/factures/transactions, moves `user_id` and `client_documents` to `targetClientId`, optionally fills blank fields on target, deletes the empty `PENDING` shell row, notifies the client, and writes an `audit_logs` record.

### 4. Returns, Refunds, and Ledger Sign Conventions
- Sign convention remains strictly unchanged: `running_balance = prev_balance + debit - credit`.
  - `> 0`: Client owes store (Dette / Créance).
  - `< 0`: Store owes client (Avoir / Crédit client).
- **Order Return (`POST /admin/orders/:id/returns`)**:
  - Validates order is `DELIVERED` or `COMPLETED` and each line's `quantity <= ordered_qty - already_returned_qty`.
  - Computes return amounts proportionally from locked `order_items.unit_price` and `tva`.
  - For each item with `restock = true`, locks `stock` in sorted `product_id` order, increments `physical_quantity`, and inserts `stock_movements` (`movement_type = 'RETURN'`).
  - For named clients: always posts `[CREDIT] CREDIT_NOTE` (`referenceType: 'RETURN'`, `referenceId: return.id`). If `settlementMode === 'REFUND'`, also inserts `client_refunds` and posts `[DEBIT] REFUND` (`referenceType: 'REFUND'`, `referenceId: refund.id`) in the same transaction.
  - For anonymous `CLT-COMPTOIR`: requires `settlementMode === 'REFUND'`, inserts `client_refunds` without touching `CLT-COMPTOIR` balance.
- **Standalone Refund (`POST /admin/clients/:id/refunds`)**:
  - Locks client row `FOR UPDATE`, verifies `current_balance < 0` and `amount <= Math.abs(current_balance)`.
  - Inserts `client_refunds` (`return_id = NULL`) and posts `[DEBIT] REFUND` (`referenceType: 'REFUND'`).
- **Manual Adjustment (`POST /admin/clients/:id/adjustments`)**:
  - Accepts `{ direction: 'DEBIT' | 'CREDIT', amount, reason, transactionDate? }` and appends an `ADJUSTMENT` ledger entry + audit log.

### 5. Role Permissions & UI Contract
- Both `ADMIN` and `ACCOUNTANT` are permitted on:
  - `POST /admin/clients`, `PATCH /admin/clients/:id`, `POST /admin/clients/:id/activate-online`
  - `POST /admin/clients/:id/payments`, `POST /admin/clients/:id/refunds`, `POST /admin/clients/:id/adjustments`
  - `POST /admin/orders/:id/returns`, `GET /admin/orders/:id/returns`
- `ADMIN`-only remains on B2B online application approval/rejection/suspension/reactivation and `link-existing` merge (to preserve existing approval governance).
- All new/updated Vue screens strictly follow `.agent/rules/ui-contract.md` (existing UI primitives only, tokens, no bare `<button>/<input>/<select>`, French copy, `Money`/`DateTime`/`Phone`/`StatusPill` primitives, neutral `0,00 DA`, clear Avoir label for negative balances).

## Risks / Trade-offs

- **[Existing historical data with prior POS+Facture double-debits or undelivered credit orders]** → Mitigation: Do not mutate append-only `client_transactions` automatically in migration; expose the new manual `ADJUSTMENT` action so staff can reconcile any pre-existing discrepancy cleanly with an audit trail.
- **[Cash timbre fiscal (1%) added only on Facture issuance]** → Mitigation: Keep `orders.total_ttc` as the receivable base; if a `CASH` facture adds timbre on top of a credit order, surface the timbre line clearly on the fiscal invoice PDF without corrupting the order's ledger reconciliation.
- **[Staff typing wrong email when activating an offline client]** → Mitigation: Allow regenerating/updating the email while `must_change_password = true` (before the client has activated and logged in) so typos can be fixed safely.
- **[Partial payment UX complexity at POS]** → Mitigation: Keep single-click presets (`Comptant`, `Acompte / Partiel`, `À crédit`) where `Comptant` defaults `amountPaid = totalTtc` and `À crédit` defaults `amountPaid = 0`, so cashiers stay fast during rush hours.

## Migration Plan

1. Apply `backend/src/db/migrations/002_offline_clients_returns_refunds.sql` (idempotent `IF NOT EXISTS` / `DO $$` constraint updates, recorded in `schema_migrations`).
2. Deploy updated backend services and routes (backwards-compatible with existing `POST /admin/pos/sale` and `POST /admin/clients/:id/payments` payloads: omitting `amountPaid` defaults to `0` for `ON_CREDIT` and `totalTtc` for `CASH`/`CHECK`/`TRANSFER`).
3. Deploy updated frontend admin views, POS view, and public `/activate-account` route.
4. Run verification scripts and UI verification checks across desktop/mobile widths.
