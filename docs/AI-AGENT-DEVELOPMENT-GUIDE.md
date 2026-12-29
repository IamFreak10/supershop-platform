# AI agent development guide

This guide governs implementation work in this repository. Product requirements live in the SuperShop architecture and sprint documents; this file defines the working method.

## Goal for this sprint

Deliver the secure order core in six daily vertical slices, as described in [SPRINT-PLAN.md](SPRINT-PLAN.md). A slice is complete only when its schema/migration, server logic, API contract, authorization, tests, and minimal user-facing state are all present.

Do not expand into payments, POS connectors, loyalty, subscriptions, polished mobile UX, white-label release builds, AI/ML, microservices, or a multi-merchant cart during this sprint.

## Non-negotiable engineering rules

1. Read the relevant product and architecture documents before changing a module. For any UI/UX work (`apps/merchant-app`, `apps/customer-app`, `apps/storefront`, `apps/admin-web`), also read [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) and the relevant app brief (such as [MERCHANT-APP-UI-UX-BRIEF.md](MERCHANT-APP-UI-UX-BRIEF.md)).
2. Use strict TypeScript. Do not introduce `any` unless isolated and justified in a code comment.
3. Keep the NestJS API a modular monolith: controllers are thin, application services own business rules, and repositories own persistence.
4. Resolve tenant, membership, role, and branch scope on the server. Never trust identifiers, roles, prices, discounts, totals, or payment claims supplied by a client.
5. Every tenant-owned query must use server-resolved tenant scope. Branch-scoped actions require both tenant and branch authorization.
6. Use a database transaction for inventory, order, payment, reservation, and status-history mutations.
7. Inventory changes require an append-only ledger entry. Do not mutate balances alone.
8. Use idempotency keys for checkout, reservations, webhooks, imports, and other retryable external operations.
9. Order status changes are explicit commands with a validated state transition, actor, reason, and status-history record; never expose arbitrary status PATCH.
10. Store money as integer minor units or database decimals—not JavaScript floating point.
11. Do not log secrets, tokens, full addresses, payment data, or unnecessary customer data. Never commit `.env` files.
12. Add loading, empty, error, and retry states to every UI surface touched.
13. Keep UI/UX utilitarian and grounded in [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md): surface contrast over nested card borders, single accent (`#0F6A56`), `tabular-nums` for counts/money/codes, 44×44pt minimum touch targets, real icons (no emoji/broken Unicode placeholders), and no dead tabs, fake controls, sparkle tips, or AI-style mesh gradients.

## Standard delivery loop

1. State the task and measurable acceptance criteria in the pull request or task record.
2. Inspect the affected code, database model, API contract, and related tests.
3. Propose the smallest viable vertical slice. Ask one focused question if a business decision truly blocks safe implementation.
4. Implement only that slice. Avoid unrelated refactors and dependency upgrades.
5. Add or update unit, integration, authorization, and contract tests appropriate to the change.
6. Run the checks below and fix regressions caused by the change.
7. Update documentation, migration notes, and the user-visible behavior where needed.
8. Report changed files, commands run, test results, manual verification steps, and remaining risks.

## Definition of done

A feature is done only when:

- Acceptance criteria and tenant/branch authorization behavior are explicit.
- Inputs and outputs are validated at the API boundary.
- Errors use the standard API shape and do not disclose sensitive information.
- A reversible migration or documented forward-fix exists for schema changes.
- Automated tests cover business rules, authorization boundaries, and retry/idempotency behavior where applicable.
- Relevant user interfaces handle loading, empty, error, and retry states.
- Sensitive actions are auditable.
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` pass.

## Sprint daily gates

| Day | Required evidence before moving on                                                   |
| --- | ------------------------------------------------------------------------------------ |
| 1   | Fresh clone setup works; infrastructure is healthy; API health checks respond        |
| 2   | Tenant A cannot access Tenant B; manager/seller and branch restrictions tested       |
| 3   | Branch prices/availability are isolated; inactive products are not public            |
| 4   | Concurrent final-unit reserve cannot oversell; ledger and balance stay consistent    |
| 5   | Checkout total is server-calculated; duplicate request returns one order/result      |
| 6   | Only valid fulfillment transitions work; handover credential is one-time and expires |

## Commands

```bash
pnpm infra:up
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Use `pnpm infra:down` to stop the local PostgreSQL and Redis containers. Do not remove volumes unless deliberately resetting development data.

## Pull-request checklist

- [ ] Scope is limited to one sprint slice.
- [ ] No client-controlled tenant, branch, price, total, role, or payment assertion is trusted.
- [ ] New data access is tenant- and branch-scoped where required.
- [ ] Transactions, idempotency, and audit/history are applied where relevant.
- [ ] Tests cover the success path and key denial/failure paths.
- [ ] All required checks pass.
- [ ] Documentation and manual verification notes are included.
