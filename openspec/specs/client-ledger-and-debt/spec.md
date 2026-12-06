# client-ledger-and-debt Specification

## Purpose
Delivery-triggered receivable debt accounting, effective credit-exposure enforcement, debt repayments (versements) with explicit order allocations, manual ledger adjustments, and negative-balance (Avoir) handling.

## Requirements

### Requirement: Single-Source-of-Truth Delivery Debt Posting
The system SHALL post the client's receivable debit (`INVOICE` transaction in `client_transactions`) once and only once when merchandise is handed over (`DELIVERED` transition for online/staff orders, or immediate counter handoff at POS), and SHALL NOT re-debit the order's TTC when an official `FACTURE` is issued.

#### Scenario: Online or staff credit order transitions to DELIVERED
- **WHEN** an order with `payment_method = 'ON_CREDIT'` transitions from `READY` to `DELIVERED`
- **THEN** the system deducts physical and reserved stock and appends a single `INVOICE` debit entry equal to `orders.total_ttc` to `client_transactions` referencing `ORDER`

#### Scenario: Online or staff non-credit order delivered with immediate full or partial payment
- **WHEN** staff transitions an order (`CASH`, `CHECK`, or `TRANSFER`) from `READY` to `DELIVERED` and confirms `amountPaid` collected at pickup/delivery (which may be full, partial, or zero)
- **THEN** the system posts an `INVOICE` debit for `orders.total_ttc` and, if `amountPaid > 0`, records a `client_payments` entry, a `payment_allocations` row, and a `PAYMENT` credit for `amountPaid`, leaving any unpaid remainder on `clients.current_balance`

#### Scenario: Generating an official Facture after delivery or POS sale
- **WHEN** staff issues a `FACTURE` for an order that was already debited at POS or `DELIVERED`
- **THEN** the system creates the immutable fiscal document without posting a duplicate `INVOICE` debit for the order's TTC

#### Scenario: Voiding a Facture without merchandise return
- **WHEN** staff voids an issued `FACTURE` (e.g., to correct fiscal header details)
- **THEN** the system marks the facture `VOIDED` and does NOT erase the underlying order's delivered debt from the client ledger (debt reductions happen only via payments, returns/credit notes, or explicit adjustments)

### Requirement: Effective Credit Exposure Guard
The system SHALL enforce `clients.credit_limit` against effective exposure — defined as `current_balance + sum(total_ttc of open undelivered ON_CREDIT orders) + new_unpaid_amount <= credit_limit` — whenever a new credit order or partial-credit POS sale is created.

#### Scenario: Prevent exceeding credit limit via multiple pending online orders
- **WHEN** a client with `credit_limit = 100000` and `current_balance = 0` already has a `PENDING` credit order of `80000` and tries to place a second `ON_CREDIT` order of `50000`
- **THEN** the system rejects the second order with HTTP 422 (`CREDIT_LIMIT_EXCEEDED`) showing current balance, pending open credit exposure, and remaining available credit

### Requirement: Client Debt Repayments (Versements) and Allocations
The system SHALL allow `ADMIN` and `ACCOUNTANT` to record client debt repayments (`CASH`, `CHECK`, `TRANSFER`) with optional explicit per-order allocations, accessible both from the Client Ledger and directly from the Clients Directory.

#### Scenario: Record a debt repayment allocated to specific orders
- **WHEN** staff records a `50000 DA` repayment for a client with explicit allocations (`30000 DA` to Order A, `20000 DA` to Order B)
- **THEN** the system validates that allocation sums do not exceed the payment amount, inserts `client_payments` (`PAY-YYYY-XXXX`), inserts the exact `payment_allocations` rows, appends a `PAYMENT` credit to `client_transactions`, and reduces `current_balance` by `50000 DA`

#### Scenario: Overpayment creates a store credit (Avoir)
- **WHEN** a client with `current_balance = 20000 DA` pays `30000 DA`
- **THEN** the system accepts the repayment and sets `current_balance = -10000 DA`, which the UI clearly displays as a credit in the client's favor ("Avoir client : 10 000,00 DA") rather than debt owed

### Requirement: Manual Ledger Adjustments
The system SHALL allow `ADMIN` and `ACCOUNTANT` to append immutable `ADJUSTMENT` entries (either debit or credit, never both) with a mandatory explanatory reason for opening balances, commercial rebates, write-offs, or error corrections.

#### Scenario: Post a manual credit adjustment (commercial rebate)
- **WHEN** an `ADMIN` or `ACCOUNTANT` submits a credit adjustment of `5000 DA` with reason `"Remise commerciale fin de chantier"`
- **THEN** the system appends an `ADJUSTMENT` credit entry to `client_transactions`, updates `clients.current_balance`, and records the action in `audit_logs`
