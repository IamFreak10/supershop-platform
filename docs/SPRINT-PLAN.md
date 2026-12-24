# Six-day delivery plan

This is a deliberately narrow plan for an MVP foundation and the first two vertical slices. Each day ends with a demonstrable, tested increment.

| Day | Outcome                                                   | Acceptance check                                              |
| --- | --------------------------------------------------------- | ------------------------------------------------------------- |
| 1   | Repository, local services, CI and health endpoints       | Fresh setup works; API reports live/ready                     |
| 2   | Identity, tenants, branches and RBAC schema               | Tenant and branch access rules have integration tests         |
| 3   | Catalog, variants and branch-specific prices/availability | Public tenant catalog works; cross-tenant reads fail          |
| 4   | Inventory ledger, balances and atomic reservations        | Concurrent last-item reservation cannot oversell              |
| 5   | Cart, server quote and COD/pickup checkout                | Price is recalculated server-side; retries create one order   |
| 6   | Merchant order queue and fulfillment state machine        | Valid transitions work; unauthorized/invalid transitions fail |

## Scope discipline

Customer/mobile polish, POS import, payments, subscriptions, loyalty and white-label builds remain after this sprint. Day 6 should be a stable core workflow, not a finished commercial product.

## Daily operating rhythm

1. Select only the day’s acceptance criteria before coding.
2. Build schema, service, API, authorization test, then minimal UI in one vertical slice.
3. Run format, lint, typecheck, tests and build before handoff.
4. Keep a short decision log for product choices that affect price, inventory or fulfillment.
