# order-returns-and-refunds Specification

## Purpose
Full and partial post-delivery merchandise returns with restock vs. defective inventory handling, store credit notes, cash/check/transfer refunds (including anonymous walk-ins and standalone avoir payouts), and financial report reconciliation.

## Requirements

### Requirement: Post-Delivery Merchandise Returns (Full and Partial)
The system SHALL allow `ADMIN` and `ACCOUNTANT` to process full or partial returns of items from any `DELIVERED` or `COMPLETED` order (online or POS), tracking returned quantities per line item to prevent over-returning.

#### Scenario: Partial return of restockable items from a delivered order
- **WHEN** staff initiates a return on a `DELIVERED` order for 2 out of 5 purchased drills marked as `RESTOCK` (good condition)
- **THEN** the system creates an `order_returns` record (`RET-YYYY-XXXX`) and `order_return_items` row, increments `stock.physical_quantity` by 2, appends a `RETURN` movement (`+2`) to `stock_movements`, and calculates the exact returned HT, TVA, and TTC from the original locked `order_items` prices

#### Scenario: Return of defective or damaged item
- **WHEN** staff marks a returned item line with condition `DEFECTIVE` (`restock = false`)
- **THEN** the system records the return item with `restock = false` and does NOT increment sellable `stock.physical_quantity`

#### Scenario: Prevent returning more than remaining purchased quantity
- **WHEN** staff attempts to return 4 units of an item where 5 were purchased and 2 were already returned in an earlier return
- **THEN** the system rejects the return with HTTP 422 (`RETURN_QTY_EXCEEDED`) stating the maximum returnable quantity is 3

### Requirement: Return Financial Settlement (Store Credit vs. Immediate Payout)
The system SHALL settle the monetary value of a return either as a credit on the client's account (`CREDIT_NOTE`) or as an immediate cash/check/transfer refund (`REFUND`), while requiring immediate payout for anonymous walk-in (`CLT-COMPTOIR`) returns.

#### Scenario: Named client returns goods for store credit / debt reduction
- **WHEN** staff processes a `20000 DA` return for a named client with settlement mode `CREDIT_NOTE` (avoir / déduction de dette)
- **THEN** the system appends a `CREDIT_NOTE` credit of `20000 DA` to `client_transactions`, reducing their `current_balance` by `20000 DA` (reducing debt or creating a negative avoir balance)

#### Scenario: Named client returns goods and receives immediate cash refund
- **WHEN** staff processes a `20000 DA` return for a named client with settlement mode `REFUND` via `CASH`
- **THEN** the system posts a `CREDIT_NOTE` credit of `20000 DA` and a `REFUND` debit of `20000 DA` on `client_transactions` (leaving net balance unchanged) and inserts a `client_refunds` record (`RMB-YYYY-XXXX`) for `20000 DA` with method `CASH`

#### Scenario: Anonymous walk-in client returns goods
- **WHEN** staff processes a `12000 DA` return on a `CLT-COMPTOIR` order
- **THEN** the system enforces an immediate payout (`CASH`, `CHECK`, or `TRANSFER`), rejects `CREDIT_NOTE` settlement with HTTP 422 (`CREDIT_NOTE_FORBIDDEN_FOR_WALKIN`), and records a `client_refunds` entry (`RMB-YYYY-XXXX`)

### Requirement: Standalone Client Refunds (Remboursement d'Avoir)
The system SHALL allow `ADMIN` and `ACCOUNTANT` to refund money (`CASH`, `CHECK`, or `TRANSFER`) directly to a named client who has a negative balance (credit/avoir in their favor) without a new merchandise return.

#### Scenario: Refund client's negative balance (avoir) in cash
- **WHEN** a client has `current_balance = -15000 DA` and staff records a `15000 DA` `CASH` refund with reason `"Remboursement trop-perçu"`
- **THEN** the system inserts a `client_refunds` record (`RMB-YYYY-XXXX`), appends a `REFUND` debit of `15000 DA` to `client_transactions`, updates `current_balance` to `0 DA`, logs an audit entry, and notifies the client if they have an online user account

#### Scenario: Prevent standalone refund exceeding available client credit
- **WHEN** staff attempts to record a standalone refund of `20000 DA` for a client whose `current_balance` is `-15000 DA` (or `>= 0`)
- **THEN** the system rejects the request with HTTP 422 (`REFUND_EXCEEDS_CLIENT_CREDIT`)

### Requirement: Financial Report Reconciliation for Returns and Refunds
The system SHALL reconcile merchandise returns and store refunds across executive dashboard KPIs and the Income Statement (P&L).

#### Scenario: Dashboard net cash and P&L reconciliation after return and refund
- **WHEN** an order of `50000 DA` HT (`30000 DA` COGS) has `10000 DA` HT (`6000 DA` COGS) returned and restocked with a cash refund
- **THEN** the dashboard reports gross payments, total refunds, and net cash collected (`payments - refunds`), and the Income Statement reflects the reduced net revenue and subtracts the `6000 DA` restocked return COGS from total COGS
