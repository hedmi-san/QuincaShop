# in-shop-sales-pos Specification

## Purpose
TBD - created by archiving change catalog-stock-pos-modules. Update Purpose after archive.
## Requirements
### Requirement: Counter Sales Point of Sale Interface
The system SHALL provide an ergonomic counter sales interface for cashiers to rapidly process physical store walk-in purchases.

#### Scenario: Cashier opens POS screen
- **WHEN** staff accesses `/admin/pos`
- **THEN** the system loads product catalog search, customer selection defaulting to "Client Comptoir", and an empty active sale cart

### Requirement: Available Stock Verification at Counter
The system SHALL verify that selected quantities do not exceed available stock before validating a counter sale.

#### Scenario: Attempt to sell more than available quantity
- **WHEN** cashier attempts to add or checkout 10 items when only 4 are available
- **THEN** the system blocks the action and informs the cashier that available stock is insufficient

### Requirement: Atomic Counter Checkout & Stock Decrement
The system SHALL execute the counter sale atomically, creating an order with status `DELIVERED`, decrementing physical stock immediately, and recording payment and ledger entries consistently under the delivery-based debt rule.

#### Scenario: Cash walk-in sale completion
- **WHEN** cashier collects full cash payment from a walk-in customer (`CLT-COMPTOIR`) and clicks "Encaisser la vente"
- **THEN** an order is created with status `DELIVERED`, physical stock is decremented with a `SALE` movement, payment is registered in `client_payments`, and a printable counter receipt/bon is displayed

#### Scenario: Credit sale to named client (B2B or Individual)
- **WHEN** cashier selects an active named client (`B2B` or `INDIVIDUAL`, online or offline) and chooses full credit (`amountPaid = 0`)
- **THEN** the system verifies effective credit exposure (`current_balance + pending_credit_orders + totalTtc <= credit_limit`), creates the `DELIVERED` order, decrements physical stock, and posts a single `INVOICE` debit for `totalTtc` to `client_transactions`

#### Scenario: Counter sale with immediate official Facture does not double-debit
- **WHEN** cashier completes a credit or partial-credit counter sale with "Émettre une facture officielle immédiate" checked
- **THEN** the system creates the order, debits the client's ledger exactly once for the order's TTC, credits any `amountPaid`, and issues the `FACTURE` without posting a second debit

### Requirement: Quick Client Creation from POS
The system SHALL allow cashiers (`ADMIN` or `ACCOUNTANT`) to create a new named offline client (`B2B` or `INDIVIDUAL`) directly from the POS screen without leaving or losing their active cart.

#### Scenario: Cashier creates a new client mid-sale at POS
- **WHEN** cashier has items in the POS cart, clicks "+ Nouveau client", enters client type (`B2B` or `INDIVIDUAL`), name, phone, optional fiscal IDs, and optional credit limit, and submits
- **THEN** the system creates the active offline client (`CLT-XXXX`), refreshes the POS client list, automatically selects the new client, and preserves the existing cart items

### Requirement: Partial Payment (Acompte / Paiement Mixte) at Counter
The system SHALL allow named clients (`B2B` or `INDIVIDUAL`) at POS to pay a partial amount (`0 < amountPaid < totalTtc`) via `CASH`, `CHECK`, or `TRANSFER` while placing the unpaid remainder (`totalTtc - amountPaid`) on credit within their credit limit.

#### Scenario: Partial cash payment plus credit remainder for a named client
- **WHEN** a named client with `credit_limit = 100000` and `current_balance = 20000` makes an `80000 DA` POS purchase and pays `30000 DA` in `CASH` (leaving `50000 DA` unpaid)
- **THEN** the system verifies `20000 + pending_credit + 50000 <= 100000`, creates the `DELIVERED` order, records a `30000 DA` `client_payments` entry allocated to the order, posts an `INVOICE` debit of `80000 DA` and a `PAYMENT` credit of `30000 DA` in `client_transactions` (resulting in `current_balance = 70000 DA`), and displays the paid amount and remaining balance due on the printable receipt

#### Scenario: Walk-in client cannot make partial or credit payments
- **WHEN** the selected customer is the default walk-in (`CLT-COMPTOIR`) and `amountPaid < totalTtc` or `paymentMethod = 'ON_CREDIT'`
- **THEN** the system blocks checkout with HTTP 422 (`CREDIT_FORBIDDEN_FOR_WALKIN`)

