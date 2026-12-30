# SuperShop Platform

Multi-tenant SuperShop commerce and fulfillment platform.

## Project progress

The project has completed the MVP foundation, customer ordering core, merchant fulfillment slice, and Phase 6 customer experience (responsive web storefront, customer mobile app, guest browse with phone OTP checkout, timestamped order timeline, and in-app notifications with push-token registration).

```mermaid
flowchart LR
    P0[Phase 0\nFoundation] --> P1[Phase 1\nIdentity, tenants & RBAC]
    P1 --> P2[Phase 2\nCatalog & pricing]
    P2 --> P3[Phase 3\nInventory ledger]
    P3 --> P4[Phase 4\nCart & checkout]
    P4 --> P5[Phase 5\nMerchant fulfillment]
    P5 --> P6[Phase 6\nCustomer experience]
    P6 --> P7[Phase 7\nPOS integration]
    P7 --> P8[Phase 8\nSaaS operations]
    P8 --> P9[Phase 9\nRetention & growth]

    classDef done fill:#d1fae5,stroke:#059669,color:#064e3b;
    classDef current fill:#fef3c7,stroke:#d97706,color:#78350f;
    classDef next fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class P0,P1,P2,P3,P4,P5,P6 done;
    class P7 current;
    class P8,P9 next;
```

| Phase | Area                                                          | Status         |
| ----- | ------------------------------------------------------------- | -------------- |
| 0     | Repository foundation, health checks and local infrastructure | ✅ Complete    |
| 1     | Identity, tenants, branches and RBAC                          | ✅ Complete    |
| 2     | Catalog, variants, pricing and availability                   | ✅ Complete    |
| 3     | Inventory ledger, reservations and auditing                   | ✅ Complete    |
| 4     | Cart, server-side pricing and COD/pickup checkout             | ✅ Complete    |
| 5     | Merchant order queue and fulfillment state machine            | ✅ Complete    |
| 6     | Customer storefront/app, order timeline and notifications     | ✅ Complete    |
| 7     | POS CSV import, validation preview and sync jobs              | 🚧 In progress |
| 8     | Tenant onboarding and subscription foundations                | 🚧 In progress |
| 9     | Saved lists and reorder                                       | 🚧 In progress |

### Current visual application status

The customer app and responsive web storefront (`apps/storefront`) now support guest browsing, search, category filters, multi-image product details, cart management, phone OTP (with 30s resend cooldown) or email sign-in, sign-out, server-side checkout quotes with payload-bound idempotency keys, order history, timestamped order status timelines (`order_status_history`), itemized receipt breakdowns, handover-readiness notices, retryable error states, and an in-app notifications inbox (`Alerts`) with unread filtering and mark-read actions. The merchant app includes a branch-scoped fulfillment queue with accept, reject/cancel, picking, packing, pickup readiness, dispatch, and handover completion actions. Both customer clients run in clearly labeled **Demo** mode when API environment variables are absent:

- Customer mobile app (`apps/customer-app`): `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_TENANT_SLUG`, `EXPO_PUBLIC_BRANCH_ID`, and optional `EXPO_PUBLIC_ACCESS_TOKEN` (guests can browse and verify via OTP without a preconfigured token).
- Web storefront (`apps/storefront`): `NEXT_PUBLIC_API_URL`, and optional `NEXT_PUBLIC_TENANT_SLUG` / `NEXT_PUBLIC_BRANCH_ID`.

The [admin console](apps/admin-web/src/app/page.tsx) (`http://localhost:3002`) provides authenticated merchant operations backed by the live API: overview KPIs, full catalog CRUD with variants, multi-image upload/reorder/delete (up to 6 images per product), category management, branch pricing and availability, inventory ledger balances/adjustments/thresholds/history, branch-scoped order queue and fulfillment transitions (including 6-digit handover completion and inline cancel confirmation), branch and staff RBAC management, and tenant branding settings.

Adapters are configured via environment variables (see [.env.example](.env.example)):

- **Media storage:** `STORAGE_DRIVER=local` (dev/test disk storage with HMAC-signed upload URLs and magic-byte validation served at `/api/v1/media`) or `STORAGE_DRIVER=s3` (zero-dependency AWS SigV4 adapter for AWS S3, Cloudflare R2, or MinIO; required in production).
- **SMS OTP:** `OTP_DRIVER=noop` (dev/test only, returns `devCode`) or `OTP_DRIVER=webhook` (`SMS_WEBHOOK_URL` bridge without logging phone numbers or codes).
- **Push notifications:** `PUSH_DRIVER=noop` (dev/test only) or `PUSH_DRIVER=expo` (batched Expo Push Service delivery).
- **Payments:** SSLCommerz is available only as a developer sandbox adapter; live payment processing is intentionally unsupported.

### SSLCommerz sandbox checkout (developers only)

The customer web and mobile checkouts show **SSLCommerz sandbox** only when the API is explicitly configured with `SSLCOMMERZ_DRIVER=sandbox`. The API always calls the fixed `https://sandbox.sslcommerz.com` endpoints, validates successful returns/IPNs with SSLCommerz's transaction validation API, and checks transaction ID, amount, currency, and risk level before marking an order paid. Production startup rejects `SSLCOMMERZ_DRIVER=sandbox`; do not use production store credentials.

To test locally:

1. Create a sandbox account and obtain its store ID/password from the [SSLCommerz developer portal](https://developer.sslcommerz.com/).
2. Start PostgreSQL/Redis and apply migrations with `pnpm infra:up` and `pnpm db:migrate`.
3. Run the API with `SSLCOMMERZ_DRIVER=sandbox`, `SSLCOMMERZ_STORE_ID`, and `SSLCOMMERZ_STORE_PASSWORD` set in the untracked `.env`.
4. Set `SSLCOMMERZ_CALLBACK_BASE_URL` to a public HTTPS developer tunnel pointing at the API. SSLCommerz must be able to reach the success, fail, cancel, and IPN callback routes; `localhost` alone is not reachable by the provider.
5. Set `SSLCOMMERZ_RETURN_URL` to the developer storefront URL (defaults to `http://localhost:3001`). For native customer-app testing, use `supershop-customer://payment-return` and rebuild the Expo app so its custom scheme is registered. This setting selects one return target at a time. Sign in with a customer that has a phone number, and select **SSLCommerz sandbox** at checkout. Sandbox transactions must be between BDT 10.00 and BDT 500,000.00.
6. Complete the transaction using test payment details provided by the sandbox account/docs. Never use a real card or live store credentials.

Sandbox sessions and transactions are recorded in `payments`; an unvalidated, mismatched, or risk-flagged transaction is never marked paid. A payment validation outage leaves the order unpaid. Sandbox mode is disabled by default and is not a production payment option.

`pnpm db:seed` idempotently seeds system RBAC roles/permissions, demo tenant `green-basket` (`BAR-01` and `BAR-02`), 4 categories, 6 products matching the demo catalog with real multi-image galleries mirrored to local dev media storage, branch-specific prices, and opening append-only inventory ledger entries/balances (with `Brown Farm Eggs` intentionally low-stock in `BAR-01`).

**Last verified:** `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, API unit tests (11 suites, 26 tests), `admin-web` unit tests (5 tests), `customer-app` unit tests (6 tests), `storefront` unit tests (3 tests), and all API integration suites (5 suites, 25 tests — tenancy/RBAC, catalog + signed local media upload/serve/delete, inventory, fulfillment, and Phase 6 customer experience) passed with local PostgreSQL and Redis. CI now runs both static/unit checks and the Postgres/Redis integration job on PRs and pushes to `main`.

## Prerequisites

- Node.js 22 LTS
- pnpm 11 (`corepack enable` if pnpm is not installed)
- Docker with Docker Compose

## Local setup

```bash
git clone <repository-url>
cd supershop-platform
cp .env.example .env
pnpm install
pnpm infra:up
pnpm --filter @supershop/api dev
```

In another terminal, start the storefront:

```bash
pnpm --filter @supershop/storefront dev
```

To preview the customer mobile experience in Expo:

```bash
pnpm --filter @supershop/customer-app dev
```

Without Expo API environment variables, the customer app uses a local demo catalog so the visual flow can be tested immediately. Without `NEXT_PUBLIC_API_URL`, the web storefront similarly runs in demo mode.

Then verify:

```bash
curl http://localhost:3000/api/v1/health/live
curl http://localhost:3000/api/v1/health/ready
```

The storefront is at `http://localhost:3001`; PostgreSQL and Redis are local-only services exposed on ports 55432 and 56379 for development, avoiding common local-service port conflicts.

## Environment

Copy `.env.example` to `.env`. It contains development-only values; never commit a real `.env`. Production credentials belong in the deployment secret manager.

## Commands

| Command             | Purpose                               |
| ------------------- | ------------------------------------- |
| `pnpm infra:up`     | Start PostgreSQL and Redis            |
| `pnpm infra:down`   | Stop local infrastructure             |
| `pnpm dev`          | Start API and storefront concurrently |
| `pnpm format`       | Format source files                   |
| `pnpm format:check` | Check formatting                      |
| `pnpm lint`         | Run workspace static checks           |
| `pnpm typecheck`    | Run strict TypeScript checks          |
| `pnpm test`         | Run workspace tests                   |
| `pnpm build`        | Produce production builds             |

## Structure

```text
apps/       API, storefront, admin, customer and merchant applications
packages/   shared config, contracts, types and future database schema/migrations
infrastructure/docker/  local PostgreSQL and Redis
docs/       plans and architecture decisions
```

See [the sprint plan](docs/SPRINT-PLAN.md) for the delivery sequence.
All implementation work must follow the [AI agent development guide](docs/AI-AGENT-DEVELOPMENT-GUIDE.md).
