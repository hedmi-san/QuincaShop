## 1. Database Migration & Numbering

- [x] 1.1 Create `backend/src/db/migrations/002_offline_clients_returns_refunds.sql` adding `clients.client_type` (`B2B` | `INDIVIDUAL`), extending `email_tokens.purpose` with `ACTIVATE_ACCOUNT`, creating `order_returns`, `order_return_items`, and `client_refunds` tables + indexes, and recording `'002_offline_clients_returns_refunds'` in `schema_migrations`
- [x] 1.2 Extend `SequenceKey` in `backend/src/services/numbering.service.ts` with `'RET'` and `'RMB'` and verify migration applies cleanly on PostgreSQL

## 2. Backend — Offline Clients, Editing, Online Activation & Duplicate Linking

- [x] 2.1 Update `createManualClient` and `getClients` in `backend/src/services/client.service.ts` to support `clientType` (`B2B` | `INDIVIDUAL`), optional `openingBalance` (posting an initial `ADJUSTMENT` entry in `client_transactions` when non-zero), and filters for `clientType`, `channel` (`ONLINE` | `OFFLINE`), and `debtorsOnly`
- [x] 2.2 Implement `updateClient` (`PATCH /admin/clients/:id`) in `client.service.ts` and `admin-client.routes.ts` allowing `ADMIN` and `ACCOUNTANT` to edit client contact info, fiscal IDs, `clientType`, and `creditLimit` with audit logging
- [x] 2.3 Implement staff-initiated online activation (`POST /admin/clients/:id/activate-online` for `ADMIN` & `ACCOUNTANT`) generating a 72-hour single-use `ACTIVATE_ACCOUNT` token and copyable `/activate-account?token=...` URL (supporting link regeneration while `must_change_password = true`)
- [x] 2.4 Implement public `POST /auth/activate-account` (and optional token validation endpoint) in `auth.service.ts` and `auth.routes.ts` to let an activated offline client set their password and log in with full historical access
- [x] 2.5 Implement offline candidate matching (`GET /admin/clients/:id/matches`) and transactional linking (`POST /admin/clients/:id/link-existing`, `ADMIN`-only) to merge a `PENDING` self-registration's login and documents onto an existing offline client without duplicating records

## 3. Backend — Delivery-Based Debt Rule, Effective Exposure, Payments & Adjustments

- [x] 3.1 Add `getClientEffectiveExposure` helper and `recordManualAdjustment` (`POST /admin/clients/:id/adjustments`, `ADMIN` & `ACCOUNTANT`) in `backend/src/services/ledger.service.ts`
- [x] 3.2 Update `order.service.ts` (`placeOrder` and `updateOrderStatus` → `DELIVERED`) and `admin-order.routes.ts` (`POST /admin/orders`) to enforce effective credit exposure on creation and post the single `INVOICE` debit (plus optional immediate `amountPaid` payment credit) atomically on `DELIVERED`
- [x] 3.3 Update `facture.service.ts` (`createFactureFromOrder` and `voidFacture`) so issuing a `FACTURE` does not double-debit already-delivered orders and voiding a `FACTURE` does not erroneously wipe out delivered merchandise debt
- [x] 3.4 Enhance `payment.service.ts` and `admin-client.routes.ts` to support explicit per-order allocation amounts (`allocations: [{ orderId, amount }]`) while preserving backwards compatibility with `allocatedOrderIds`

## 4. Backend — POS Quick-Client & Partial Payments (Acompte)

- [x] 4.1 Update `GET /admin/pos/init` in `backend/src/routes/admin-pos.routes.ts` to include `client_type`, `user_id` indicator, and `pending_credit_exposure` for all active named clients (`B2B` and `INDIVIDUAL`)
- [x] 4.2 Update `POST /admin/pos/sale` in `backend/src/routes/admin-pos.routes.ts` to accept `amountPaid` (supporting full payment, full credit, and partial payment/acompte for named clients), validate effective credit exposure against `totalTtc - amountPaid`, forbid partial/credit for `CLT-COMPTOIR`, and post consistent `INVOICE` + optional `PAYMENT` entries without double-debiting when `issueFacture = true`

## 5. Backend — Merchandise Returns, Refunds & Report Reconciliation

- [x] 5.1 Create `backend/src/services/return.service.ts` implementing `createOrderReturn` (per-line quantity guard against previous returns, `RESTOCK` vs `DEFECTIVE` stock movement handling, `CREDIT_NOTE` ledger entry, optional immediate `client_refunds` + `REFUND` debit, and walk-in mandatory refund rule) and `getOrderReturns`
- [x] 5.2 Create `backend/src/services/refund.service.ts` (or extend `payment.service.ts`) implementing standalone `recordClientRefund` (`POST /admin/clients/:id/refunds`, validating `current_balance < 0` and `amount <= Math.abs(current_balance)`) and `getClientRefunds`
- [x] 5.3 Wire routes `POST /admin/orders/:id/returns`, `GET /admin/orders/:id/returns`, and `POST /admin/clients/:id/refunds` / `GET /admin/clients/:id/refunds` for both `ADMIN` and `ACCOUNTANT`
- [x] 5.4 Update `backend/src/services/report.service.ts` so `getDashboardKpis` reports gross payments, total refunds, and net cash collected, and `getIncomeStatement` subtracts restocked returned items' `purchase_price_snapshot` from COGS and accurately accounts for returns

## 6. Frontend — Clients Directory, Client Detail, Activation & Duplicate Merge

- [x] 6.1 Upgrade `frontend/src/views/admin/PendingClientsView.vue` (and route/nav labels) into a unified Clients Directory showing online & offline clients, `B2B`/`Particulier` & `Portail`/`Comptoir` badges, `Débiteurs` filter chip, balance column, quick "Encaisser un versement" action, and "+ Nouveau client" modal (with B2B/Individual toggle, credit limit, and opening balance)
- [x] 6.2 Add duplicate-match detection and "Lier à une fiche client existante" flow inside the pending-client review modal when reviewing self-registered `PENDING` applications
- [x] 6.3 Upgrade `frontend/src/views/admin/ClientDetailView.vue` with "Modifier le client" modal (`PATCH /admin/clients/:id`), "Activer l'accès en ligne" modal displaying a copyable activation link (for offline clients), and clear Avoir vs. Dette balance card labeling
- [x] 6.4 Add public `/activate-account` route and `frontend/src/views/auth/ActivateAccountView.vue` allowing activated offline clients to set their password from the copyable link and sign in

## 7. Frontend — POS Partial Payment, Ledger Operations & Order Returns

- [x] 7.1 Upgrade `frontend/src/views/admin/PosCounterSaleView.vue` with a quick "+ Nouveau client" modal (preserving active cart and auto-selecting the created client), unified named-client selector (`B2B` & `Particulier`), and partial payment (`Acompte / Paiement mixte`) UI displaying paid amount, credit remainder, and updated receipt breakdown
- [x] 7.2 Upgrade `frontend/src/views/admin/ClientLedgerView.vue` (and `finance.store.ts`) to display `REFUND` and `ADJUSTMENT` transaction types, clearly label negative balances as "Avoir client", support optional order allocation on versements, and add "Rembourser un avoir" (`REFUND`) and "Ajustement manuel" (`ADJUSTMENT`) modals
- [x] 7.3 Upgrade `frontend/src/views/admin/OrdersListView.vue` (and order detail modal/drawer) to collect optional immediate payment when marking an order `DELIVERED` and add a "Retour / Remboursement" modal for `DELIVERED`/`COMPLETED` orders with per-item return quantity, Good/Defective toggle, and Credit Note vs. Cash/Check/Transfer Refund settlement
- [x] 7.4 Update `frontend/src/views/admin/ReportsDashboardView.vue` to reflect net cash collected (payments minus refunds) and returned COGS in P&L

## 8. Verification & Tests

- [x] 8.1 Write and run a backend verification script (`backend/src/scripts/verify-clients-ledger-refunds.ts`) covering: offline B2B & Individual creation with opening balance, POS partial payment + Facture (verifying zero double-debit), online credit exposure guard + delivery debit, online activation via token, duplicate pending signup merge, partial restock & defective returns, walk-in cash refund, standalone avoir refund, and report reconciliation
- [x] 8.2 Verify all updated frontend views against `.agent/rules/ui-contract.md` (primitives, tokens, French copy, negative-balance Avoir display, and responsive widths)
