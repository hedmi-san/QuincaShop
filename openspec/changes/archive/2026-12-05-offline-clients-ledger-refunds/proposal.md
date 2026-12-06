## Why

Today the storefront and admin UI assume every named client registers online, leaving real-life in-shop clients (both B2B merchants and regular individuals/artisans who buy on credit or request named receipts without creating a web account) unmanageable from the UI. At the same time, the financial ledger has two accounting bugs (double-debiting POS credit sales when a facture is issued, and failing to debit delivered non-POS credit orders) and lacks partial counter payments, merchandise returns back to stock, and cash/check/transfer refunds.

## What Changes

- **Unified Client Directory & Offline Accounts**:
  - Support both `B2B` merchants (with fiscal IDs RC/NIF/NIS/ART) and `INDIVIDUAL` clients (no fiscal IDs required), whether offline (`user_id IS NULL`) or online (`user_id IS NOT NULL`), while keeping `CLT-COMPTOIR` for anonymous cash walk-ins.
  - Upgrade the admin Clients view into a unified Clients Directory (online + offline) with creation, editing (profile & credit limit), opening balance entry, and role-based access for both `ADMIN` and `ACCOUNTANT`.
  - Allow a single client profile to place online orders AND buy in-shop at POS under one shared balance, credit limit, and Grand Livre.
  - Add staff-initiated online account activation via a **copyable activation link** (`email_tokens`) so offline clients can later choose a password and inherit their full past history and balance.
  - Add **"Lier à une fiche client existante"** during `PENDING` registration review so if an offline client self-registers on `/register`, Admin can link their new login to their existing offline ledger instead of creating a duplicate client.
- **Delivery-Based Debt Rule & Complete Client Ledger**:
  - **BREAKING (accounting rule)**: Make **delivery / counter handoff** the single source of truth for posting client debt (`INVOICE` debit) on `client_transactions`. Issuing a `FACTURE` becomes a fiscal document only and no longer re-debits the order total, fixing both the POS+Facture double-debit bug and the undebited delivered credit-order bug.
  - Enforce credit limit checks using effective exposure (`current_balance + open undelivered credit orders + new order <= credit_limit`).
  - Support debt repayments (`PAYMENT` / versements) with optional per-order allocation, quick payment access from the Clients directory, manual `ADJUSTMENT` entries (opening balance, corrections, write-offs), and clear UI labeling when a client has a negative balance (credit/avoir in their favor).
- **POS Counter Workflow Enhancements**:
  - Add quick "+ Nouveau client" creation right inside the POS screen.
  - Support **partial payments (acompte / paiement mixte)** for named clients at POS (e.g., pay part in cash/check/transfer and put the unpaid remainder on credit within the client's credit limit).
- **Merchandise Returns & Store Refunds (Remboursements)**:
  - Add full and partial order returns (`order_returns` / `order_return_items`, numbered `RET-YYYY-XXXX`) with per-line restock vs. defective/damaged handling (`stock_movements` type `RETURN`).
  - Automatically post `CREDIT_NOTE` ledger entries for named clients on returns, and support immediate or standalone store payouts (`client_refunds`, numbered `RMB-YYYY-XXXX`, posting `REFUND` ledger entries) via Cash, Check, or Transfer — including anonymous walk-in cash refunds.
  - Reconcile returns and refunds in dashboard KPIs, cash collected, and P&L (COGS & net revenue).

## Capabilities

### New Capabilities
- `client-directory-and-offline-accounts`: Unified management of B2B and individual clients across online and offline channels, manual creation/editing, opening balances, copyable online activation links, and duplicate-merge linking on self-registration.
- `client-ledger-and-debt`: Delivery-triggered debt accounting, effective credit-exposure guards, debt repayments (versements) with allocations, manual ledger adjustments, and avoir (negative balance) handling.
- `order-returns-and-refunds`: Full and partial post-delivery item returns with restock/defective inventory handling, store credit notes, cash/check/transfer refunds (for named clients and walk-ins), and financial report reconciliation.

### Modified Capabilities
- `in-shop-sales-pos`: Extend counter sales to allow quick creation of named B2B/individual clients directly from POS, support partial/mixed payments (acompte + credit remainder) for named clients, and align counter checkout ledger posting with the single-source-of-truth delivery debt rule.

## Impact

- **Database**: New migration (`002_offline_clients_returns_refunds.sql`) adding `clients.client_type`, `email_tokens` purpose `'ACTIVATE_ACCOUNT'`, `order_returns`, `order_return_items`, `client_refunds`, and sequence keys `RET` and `RMB`.
- **Backend API & Services**: Updates to `client.service.ts`, `auth.service.ts`, `order.service.ts`, `facture.service.ts`, `ledger.service.ts`, `payment.service.ts`, `report.service.ts`, `admin-client.routes.ts`, `admin-pos.routes.ts`, `admin-order.routes.ts`, `auth.routes.ts`, plus new `return.service.ts` / `refund.service.ts` (or combined module) and routes. Both `ADMIN` and `ACCOUNTANT` granted access to offline client create/edit, credit limits, returns, refunds, and adjustments.
- **Frontend**: Upgraded Clients Directory & Client Detail views (create, edit, activate online link, merge pending signup), enhanced Client Ledger view (versement, refund, adjustment, avoir indicator), enhanced POS screen (quick client create, partial payment), new Return/Refund modal on Orders/POS history, and new `/activate-account` public auth route for setting a password from a copyable link.
