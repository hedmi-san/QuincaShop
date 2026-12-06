# client-directory-and-offline-accounts Specification

## Purpose
Unified management of B2B merchants and regular individual clients across online and offline (in-shop) channels, including manual creation/editing, opening balances, copyable online activation links, and duplicate-merge linking on self-registration.

## Requirements

### Requirement: Unified Client Types (B2B and Individual)
The system SHALL support both `B2B` merchant clients (with optional fiscal identifiers RC, NIF, NIS, ART) and `INDIVIDUAL` clients (regular artisans or consumers who do not possess fiscal identifiers), alongside the single default anonymous walk-in client (`CLT-COMPTOIR`).

#### Scenario: Create an offline B2B merchant client
- **WHEN** an `ADMIN` or `ACCOUNTANT` creates a client with `clientType = 'B2B'`, company name, phone, fiscal IDs (RC/NIF/NIS/ART), and an optional credit limit
- **THEN** the system persists the client with `status = 'ACTIVE'`, `user_id = NULL`, assigns the next `CLT-XXXX` code, and makes the client immediately selectable in POS and the Clients Directory

#### Scenario: Create an offline individual client without fiscal IDs
- **WHEN** an `ADMIN` or `ACCOUNTANT` creates a client with `clientType = 'INDIVIDUAL'`, full name, phone, and an optional credit limit without supplying RC, NIF, NIS, ART, or email
- **THEN** the system persists the client with `status = 'ACTIVE'`, `user_id = NULL`, assigns the next `CLT-XXXX` code, and allows named receipts, factures, and credit purchases up to their credit limit

### Requirement: Unified Clients Directory and Profile Editing
The system SHALL provide a unified Clients Directory listing online, offline, pending, active, debtor, and suspended clients, and SHALL allow both `ADMIN` and `ACCOUNTANT` to edit client profiles and credit limits.

#### Scenario: Filter clients by status, channel, or debt
- **WHEN** staff views the Clients Directory and applies filters for status, online vs. offline account access, client type (`B2B` / `INDIVIDUAL`), or clients with positive balance (`Débiteurs`)
- **THEN** the system returns matching clients with clear badges showing client type, online/offline status, current balance, and credit limit

#### Scenario: Edit client details and credit limit
- **WHEN** an `ADMIN` or `ACCOUNTANT` updates an existing client's contact information, fiscal IDs, client type, or `credit_limit` via `PATCH /admin/clients/:id`
- **THEN** the system validates the input, updates the client record, logs the old and new values in `audit_logs`, and reflects the new `credit_limit` immediately in POS and online checkout

### Requirement: Opening Balance on Manual Client Creation
The system SHALL allow staff to specify an optional `openingBalance` when creating a manual offline client to migrate pre-existing debt or store credit.

#### Scenario: Create offline client with pre-existing debt
- **WHEN** staff creates a new offline client with `openingBalance = 150000`
- **THEN** the system records `clients.opening_balance = 150000`, appends an immutable `ADJUSTMENT` transaction (debit `150000`) to `client_transactions` with description `"Solde d'ouverture"`, and sets `current_balance = 150000`

### Requirement: Unified Online and In-Shop History per Client
The system SHALL attach both online portal orders (`channel = 'ONLINE'`) and in-shop counter sales (`channel = 'STAFF'`) to the same `client_id` so a client who orders online and shops in person shares one balance, one credit limit, and one unified history.

#### Scenario: Online client makes a purchase at the physical counter
- **WHEN** an existing online client (`user_id IS NOT NULL`) visits the store and the cashier completes a POS sale under their client profile
- **THEN** the order, payment, and ledger entries are recorded under their `client_id`, immediately update their shared `current_balance`, and appear in their client portal under `/portal/orders` and `/portal/me/statement`

### Requirement: Staff-Initiated Online Activation via Copyable Link
The system SHALL allow `ADMIN` or `ACCOUNTANT` to activate online portal access for an existing offline client (`user_id IS NULL`) by generating a time-limited, single-use, copyable activation link.

#### Scenario: Generate copyable activation link for offline client
- **WHEN** staff clicks "Activer l'accès en ligne" on an offline client and supplies a valid unique email address
- **THEN** the system creates a `CLIENT` user account linked to `clients.user_id` with `email_verified = true`, creates a hashed `ACTIVATE_ACCOUNT` token in `email_tokens` valid for 72 hours, and returns a copyable `/activate-account?token=...` URL

#### Scenario: Offline client sets password and inherits history
- **WHEN** the client opens the valid activation link and submits a new password
- **THEN** the system hashes and stores the password, marks the activation token as used, and allows the client to log in and immediately see all historical orders, factures, payments, and their current balance

#### Scenario: Attempt to reuse an expired or already-used activation link
- **WHEN** someone submits a password using an expired or consumed activation token
- **THEN** the system rejects the request with HTTP 400 (`INVALID_TOKEN`) and instructs them to request a new link from the store

### Requirement: Duplicate Protection and Linking on Self-Registration
The system SHALL detect potential existing offline client matches when reviewing a `PENDING` self-registration and SHALL allow `ADMIN` to link the new login to an existing offline client instead of creating a duplicate record.

#### Scenario: Detect matching offline clients for a pending registration
- **WHEN** an `ADMIN` opens a `PENDING` self-registered client application whose phone, email, NIF, RC, or normalized name matches one or more existing offline clients (`user_id IS NULL`)
- **THEN** the system highlights those candidate offline clients and offers a "Lier à une fiche client existante" action

#### Scenario: Link pending online signup to existing offline client
- **WHEN** an `ADMIN` confirms linking a `PENDING` application to an existing offline client
- **THEN** inside a single transaction, the system transfers `user_id` and any uploaded `client_documents` to the existing offline client, optionally updates missing contact/fiscal fields, removes the empty duplicate `PENDING` row, logs an audit entry, and notifies the client that their portal access is active with their existing balance and history intact
