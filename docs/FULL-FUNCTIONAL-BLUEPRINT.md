# SuperShop Platform — Functional Blueprint

This document is an AI-ready overview of the SuperShop SaaS: architecture, roles, features, ERD, user flows, state transitions and implementation rules.

## Product

SuperShop is a multi-tenant local grocery commerce and fulfillment platform. A tenant/shop manages branches, catalog, branch pricing, inventory, online orders, pickup/delivery fulfillment, staff, POS synchronization, notifications, audit and subscription records.

## Roles

| Role               | Main capabilities                                                             |
| ------------------ | ----------------------------------------------------------------------------- |
| Customer           | Browse, search, cart, checkout, order tracking, substitution response, issues |
| Tenant owner       | Shop account, branches, managers, billing and reports                         |
| Branch manager     | Branch catalog, price, inventory, staff, orders and slots                     |
| Seller/picker      | Pick items, mark unavailable, propose substitutions, pack orders              |
| Delivery staff     | Assigned deliveries, delivery status and OTP handover                         |
| SaaS admin/support | Tenants, subscriptions, support and audited platform access                   |

## Architecture

```mermaid
flowchart TB
  C[Customer App/Web] --> API[NestJS Modular Monolith API]
  M[Merchant App] --> API
  A[SaaS Admin] --> API
  API --> DB[(PostgreSQL)]
  API --> R[(Redis)]
  API --> W[Background Workers / Outbox]
  W --> MSG[Push/SMS/Email]
  W --> POS[POS Connectors]
  API --> PAY[Payment Adapter]
  API --> WS[WebSocket Gateway]
```

Every tenant-owned record is scoped by `tenant_id`; branch records also use `branch_id`. Authorization is always server-side.

## Core ERD

```mermaid
erDiagram
  USERS ||--o{ TENANT_MEMBERS : joins
  TENANTS ||--o{ TENANT_MEMBERS : has
  TENANTS ||--o{ BRANCHES : owns
  TENANT_MEMBERS ||--o{ BRANCH_MEMBERS : assigned
  BRANCHES ||--o{ BRANCH_MEMBERS : has
  TENANTS ||--o{ CATEGORIES : owns
  TENANTS ||--o{ PRODUCTS : owns
  PRODUCTS ||--o{ PRODUCT_VARIANTS : has
  BRANCHES ||--o{ BRANCH_PRODUCTS : lists
  PRODUCTS ||--o{ BRANCH_PRODUCTS : offered
  BRANCH_PRODUCTS ||--o{ INVENTORY_BALANCES : tracks
  BRANCH_PRODUCTS ||--o{ INVENTORY_TRANSACTIONS : ledger
  BRANCH_PRODUCTS ||--o{ STOCK_RESERVATIONS : reserved
  USERS ||--o{ CUSTOMER_PROFILES : has
  TENANTS ||--o{ CUSTOMER_PROFILES : serves
  CUSTOMER_PROFILES ||--o{ CUSTOMER_ADDRESSES : saves
  CUSTOMER_PROFILES ||--o{ CARTS : owns
  CARTS ||--|{ CART_ITEMS : contains
  CUSTOMER_PROFILES ||--o{ ORDERS : places
  BRANCHES ||--o{ ORDERS : fulfills
  ORDERS ||--|{ ORDER_ITEMS : contains
  ORDERS ||--o{ ORDER_STATUS_HISTORY : history
  ORDERS ||--o{ ORDER_SUBSTITUTIONS : substitutions
  ORDERS ||--o{ PAYMENTS : payments
  ORDERS ||--o| DELIVERIES : delivery
  ORDERS ||--o| PICKUP_HANDOVERS : pickup
  TENANTS ||--o{ POS_CONNECTIONS : connects
  TENANTS ||--o{ TENANT_SUBSCRIPTIONS : subscribes
  TENANTS ||--o{ AUDIT_LOGS : records
```

### Main entities

- **Identity:** `users`, `tenants`, `tenant_members`, `branches`, `branch_members`, roles and permissions.
- **Catalog:** `categories`, `products`, `product_variants`, `branch_products` (branch-specific price/availability).
- **Inventory:** `inventory_balances`, append-only `inventory_transactions`, `stock_reservations`.
- **Customer/cart:** `customer_profiles`, `customer_addresses`, `carts`, `cart_items`.
- **Orders:** `orders`, immutable `order_items` snapshots, `order_status_history`, `order_substitutions`, `pickup_slots`.
- **Fulfillment:** `deliveries`, `pickup_handovers` with hashed, expiring OTP/QR tokens.
- **Payments/operations:** `payments`, `payment_events`, POS connections/sync jobs, promotions, coupons, audit logs and outbox events.

## Customer flow

```mermaid
flowchart TD
  START([Open app/web]) --> SHOP[Select shop and branch]
  SHOP --> BROWSE[Browse/search catalog]
  BROWSE --> CART[Add products to cart]
  CART --> QUOTE[Server validates stock and calculates quote]
  QUOTE --> MODE{Delivery or pickup?}
  MODE --> ADDRESS[Address and delivery slot]
  MODE --> PICKUP[Pickup branch and slot]
  ADDRESS --> PAY[Choose COD/pay-at-store/online]
  PICKUP --> PAY
  PAY --> CREATE[Create order with idempotency key]
  CREATE --> TRACK[Track order timeline]
  TRACK --> SUB{Substitution requested?}
  SUB -->|Yes| RESPOND[Approve/reject substitution]
  SUB -->|No| WAIT[Wait for fulfillment]
  RESPOND --> WAIT
  WAIT --> HANDOVER[Pickup QR/OTP or delivery OTP]
  HANDOVER --> COMPLETE[Order completed]
  COMPLETE --> ISSUE[Optional issue/return request]
```

## Merchant fulfillment flow

```mermaid
flowchart TD
  NEW[Pending order] --> DECIDE{Accept?}
  DECIDE -->|Reject| REJECTED[Rejected]
  DECIDE -->|Accept| PICKING[Start picking]
  PICKING --> AVAILABLE{All items available?}
  AVAILABLE -->|Yes| PACK[Pack order]
  AVAILABLE -->|No| SUBSTITUTE[Propose substitution or remove item]
  SUBSTITUTE --> CUSTOMER[Customer approves/rejects]
  CUSTOMER --> PICKING
  PACK --> TYPE{Pickup or delivery?}
  TYPE -->|Pickup| READY[Ready for pickup]
  TYPE -->|Delivery| DISPATCH[Out for delivery]
  READY --> OTP1[Verify pickup QR/OTP]
  DISPATCH --> OTP2[Verify delivery OTP]
  OTP1 --> DONE[Completed]
  OTP2 --> DONE
```

## Order state machine

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Accepted
  Pending --> Rejected
  Pending --> Cancelled
  Accepted --> Picking
  Accepted --> Cancelled
  Picking --> SubstitutionPending
  Picking --> Packed
  Picking --> Cancelled
  SubstitutionPending --> Picking
  Packed --> ReadyForPickup
  Packed --> OutForDelivery
  ReadyForPickup --> Completed
  OutForDelivery --> Completed
  Completed --> [*]
  Rejected --> [*]
  Cancelled --> [*]
```

State changes are command endpoints, never arbitrary status PATCHes. Each transition records actor, timestamp, previous state, next state and reason.

## Feature set

### MVP

- Tenant onboarding and branches
- Authentication, OTP and RBAC
- Product/category catalog
- Branch-specific price, availability and stock
- Inventory reservation and ledger
- Customer storefront, search and cart
- Server-side checkout quote
- Delivery/pickup slots
- COD and pay-at-store
- Order queue, picking, substitution, packing and handover
- Customer tracking, cancellation and issue reporting
- Push/in-app notifications
- CSV product/stock import and order export
- Audit log, subscriptions and basic metrics

### Post-MVP

Live online gateway processing, loyalty, coupons, family cart, recurring essentials, back-in-stock alerts, spending summary, group orders, memberships and advanced POS connectors. The SSLCommerz developer sandbox adapter is testing-only and does not provide live payment processing.

### Explicit non-goals

No AI/ML, LLM agents, RAG, computer vision, multi-merchant cart, full accounting/ERP, complex warehouse management, large-scale delivery optimization, microservices or separate database per tenant.

## Engineering rules

- Strict TypeScript; avoid unjustified `any`.
- Controllers are thin; business rules live in application services.
- Validate DTOs at API boundaries.
- Use DB transactions for order, payment and inventory mutations.
- Use idempotency for checkout, reservations, payments and webhooks.
- Never trust client tenant, branch, price, total, role or payment claims.
- Never mutate inventory without an append-only ledger entry.
- Store money as integer minor units or decimal, never floating point.
- Hash and expire handover OTP/QR tokens.
- Keep secrets and sensitive customer data out of logs and bundles.
- Add loading, empty, error, offline and retry states to UI.

## Source documents

- [Product scope](../../S1/docs/01-product-scope.md)
- [Architecture](../../S1/docs/02-architecture.md)
- [Database and ERD](../../S1/docs/04-database-and-erd.md)
- [Design and user flows](../../S1/docs/03-design-and-user-flows.md)
- [API contracts](../../S1/docs/05-api-contracts.md)
- [AI coding agent rules](../../S1/prompts/AI_CODING_AGENT_RULES.md)
