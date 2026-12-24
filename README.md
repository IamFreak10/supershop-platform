# SuperShop Platform

Multi-tenant SuperShop commerce and fulfillment platform.

## Project progress

The project has completed the MVP foundation, customer ordering core, and merchant fulfillment slice. Phase 6 is now in progress with the first customer-app visual slice implemented; customer order timeline and notification work remain next.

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
    class P0,P1,P2,P3,P4,P5 done;
    class P6 current;
    class P7,P8,P9 next;
```

| Phase | Area                                                          | Status         |
| ----- | ------------------------------------------------------------- | -------------- |
| 0     | Repository foundation, health checks and local infrastructure | ✅ Complete    |
| 1     | Identity, tenants, branches and RBAC                          | ✅ Complete    |
| 2     | Catalog, variants, pricing and availability                   | ✅ Complete    |
| 3     | Inventory ledger, reservations and auditing                   | ✅ Complete    |
| 4     | Cart, server-side pricing and COD/pickup checkout             | ✅ Complete    |
| 5     | Merchant order queue and fulfillment state machine            | ✅ Complete    |
| 6     | Customer storefront/app, order timeline and notifications     | 🔄 In progress |
| 7     | POS import and connector integration                          | ⏳ Planned     |
| 8–9   | SaaS operations, white-label and retention features           | ⏳ Planned     |

### Current visual application status

The customer app now includes a visual demo flow for product browsing, search, product details, cart, checkout, order confirmation and order history. The merchant app includes a branch-scoped fulfillment queue with accept, picking, packing, pickup readiness, dispatch and handover completion actions. Both apps run in demo mode by default for visual testing. Configure `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_TENANT_SLUG`, `EXPO_PUBLIC_BRANCH_ID` and `EXPO_PUBLIC_ACCESS_TOKEN` to connect them to the real API. The [admin page](apps/admin-web/src/app/page.tsx) and web storefront remain starter shells.

**Last verified:** API unit tests (6 suites, 14 tests), API integration tests (4 suites, 20 tests), package typechecks, and the Phase 5 fulfillment flow passed with local PostgreSQL and Redis available.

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

To preview the Sprint 06 customer experience in Expo:

```bash
pnpm --filter @supershop/customer-app dev
```

Without Expo API environment variables, the customer app uses a local demo catalog so the visual flow can be tested immediately.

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
