# SuperShop Platform

Multi-tenant SuperShop commerce and fulfillment platform. This repository currently contains **Phase 0 only**: the workspace, development infrastructure, basic app shells, API health checks and CI.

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

See [the sprint plan](docs/SPRINT-PLAN.md) for the proposed six-day delivery sequence.
All implementation work must follow the [AI agent development guide](docs/AI-AGENT-DEVELOPMENT-GUIDE.md).
