# SuperShop Merchant App — UI/UX Design Brief

## Product in one sentence

A branch-scoped mobile operations app that helps a neighborhood shop team receive, prepare, and hand over online orders accurately and quickly.

## Product context

SuperShop is a multi-tenant commerce and fulfillment platform. The merchant app is used by shop owners and staff at a particular branch; it is not the consumer shopping app, a POS, or a full accounting suite. The current product slice is fulfillment. The mobile app may run with local demo data or connect to the API using `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_TENANT_SLUG`, `EXPO_PUBLIC_BRANCH_ID`, and `EXPO_PUBLIC_ACCESS_TOKEN`.

### Users and conditions

- **Owner / branch manager:** monitors today's workload, checks progress, and may help resolve handovers.
- **Order operator / picker:** accepts incoming orders, locates items, prepares bags, and marks pickup or delivery readiness.
- **Delivery / pickup handoff staff:** verifies the right order and completes handover with the one-time customer code.
- Typical use is one-handed, standing or moving around a busy shop, with interruptions and variable connectivity. Make the next action obvious, text readable, and controls forgiving.

## Core user goals

1. Know immediately whether a new order needs attention.
2. Identify the right order by number, fulfillment method, age, status, and amount.
3. Move the order through only valid fulfillment steps.
4. Confirm handover without exposing or losing the one-time code.
5. Recover from loading, empty, or network/error states without losing context.

## End-to-end operational workflows

### 0. Open the branch workspace

1. Resolve the signed-in merchant, tenant, and configured active branch before showing live orders. The API scopes order reads and mutations to the tenant and branch; branch context must be visible so staff do not work the wrong location. Current app configuration pins one branch; true branch switching is not implemented yet.
2. If required API configuration is missing, label the experience **Demo mode** and use clearly synthetic orders. Do not make demo interactions look like confirmed server actions.
3. While loading, preserve the page frame and show a lightweight progress state. If loading fails, keep the current filter/search where possible and offer retry.

### 1. Receive and triage an order

1. New orders enter as `pending`; the list is newest-first from the API. Use a clear New count, a `pending` status label, and an age indicator to make urgent work scannable.
2. Operator can search by order number and combine that search with status filters. The current app fetches at most 50 newest orders and searches that loaded set; do not imply an all-history/server-wide search until pagination or server-side search exists. A status filter is a view, not a state change.
3. The compact card should answer: which order, what fulfillment method, how long it has waited, what amount/currency, and payment state. Do not claim paid unless `paymentStatus` says paid.
4. Expanding a card reveals available order context and one primary next action. The current list response does not include line items; a richer order detail is a separate fetch and future UI slice.

### 2. Accept or reject

1. **Accept:** `pending → confirmed` through the explicit transition command. Disable the button immediately while the request is in flight, then refresh/update the order and show concise success feedback.
2. **Reject/cancel:** `pending → cancelled` and `confirmed → cancelled` are valid server transitions with `order.reject` permission. The UI exposes this as a secondary destructive action inside the expanded order drawer with inline confirmation and an optional reason input; never make cancel the prominent accidental-tap action.
3. Invalid or stale transitions can return a conflict. Refresh the order and explain that its status changed elsewhere instead of blindly retrying the same transition.

### 3. Prepare and branch by fulfillment method

1. `confirmed → processing` means staff have started picking/preparing. The action is permission-gated (`order.pick`).
2. When preparation is complete, the fulfillment method determines the only valid next state:
   - **Pickup:** `processing → ready_for_pickup` (`order.pack`).
   - **Delivery:** `processing → dispatched` (`order.dispatch`).
3. Do not offer both actions for the same order. Backend rejects a pickup dispatch or a delivery marked ready for pickup.
4. On entering `ready_for_pickup` or `dispatched`, the API generates a random six-digit handover code and returns it once to the merchant, with a 30-minute expiry. Show it prominently with the order context, expiry, and a clear instruction to provide it to the customer. Do not log or persist the raw code in the app.

### 4. Verify and complete handover

1. At pickup/delivery handoff, staff open the matching ready/dispatched order and enter the customer's six-digit code.
2. Use a numeric keyboard, six-digit length limit, visible entered digits, and keep **Complete handover** disabled until all six digits are entered.
3. Submit `ready_for_pickup → completed` or `dispatched → completed` with the code (`order.complete`). The API validates hash, expiry, and one-time use.
4. On success, show Completed and update the order. Never show the code again after successful completion.
5. On invalid code, preserve the order and allow correction without falsely completing it. On expiry, explain that the code expired and provide a safe staff support/recovery path. The current API has no standalone code-regeneration operation, so the UI must not promise a resend/regenerate button.

### 5. Handle connectivity and uncertain outcomes

- While a transition request is pending, prevent duplicate taps and indicate which order is updating.
- If a request fails before the server responds, the client may not know whether the transition committed. Refresh the order/list first; do not automatically submit the transition a second time.
- For a definite API rejection (invalid transition, wrong fulfillment method, invalid/expired code, or permission denial), explain the actionable cause and preserve user-entered code when safe.
- Tenant/branch not-found or authorization failures should not leak another branch's order data; return the operator to the branch/session context flow.

### State/action map

| Current status            | Eligible next action           | Result             | Important UI behavior                                       |
| ------------------------- | ------------------------------ | ------------------ | ----------------------------------------------------------- |
| `pending`                 | Accept order                   | `confirmed`        | Highlight as new; reject is secondary and confirmable       |
| `pending`                 | Reject/cancel                  | `cancelled`        | Secondary inline confirmable action with optional reason    |
| `confirmed`               | Start preparing                | `processing`       | Show preparation action, permission-gated                   |
| `confirmed`               | Reject/cancel                  | `cancelled`        | Secondary inline confirmable action with optional reason    |
| `processing` + pickup     | Mark ready for pickup          | `ready_for_pickup` | Show one-time six-digit code returned by API                |
| `processing` + delivery   | Dispatch order                 | `dispatched`       | Show one-time six-digit code returned by API                |
| `ready_for_pickup`        | Complete handover + valid code | `completed`        | Numeric code entry; no completion without server validation |
| `dispatched`              | Complete handover + valid code | `completed`        | Numeric code entry; no completion without server validation |
| `completed` / `cancelled` | No transition                  | terminal           | Read-only terminal status                                   |

All transitions are explicit API commands with server-side state, tenant, branch, and permission checks. Demo mode can visually exercise a happy path but cannot validate the real handover credential. Never add a direct status edit control.

## Screen and information architecture

### Shipped 3-tab workspace

Only real destinations appear in the bottom tab bar (no dead `Products` or notification stubs):

1. **Queue:**
   - Compact header with store mark, active branch label (`Branch <id>` in live mode or `Demo branch` pill), and 44×44pt refresh button.
   - Clickable summary strip (`Pending`, `Preparing`, `Ready`) using `tabular-nums` that doubles as quick filter shortcuts.
   - Order-number search with clear button and horizontal filter pills (`All`, `New`, `In progress`, `Ready`) with live counts.
   - Expandable order cards with fulfillment icon/label (`Pickup` / `Delivery`), age indicator (amber urgency highlight when `pending` ≥ 15 min), semantic status badge (dot + text), tabular total, honest payment state (`Paid`, `Pay at pickup`, `Cash on delivery`, `Refunded`), one valid primary next action, and inline confirmable reject/cancel with optional reason for `pending` / `confirmed`.
   - One-time 6-digit handover code banner (dismissible, never persisted) and numeric-only 6-digit verification input when completing handover.
   - Distinct empty states for empty queue, empty filter, and zero search matches, plus explicit retryable error and notice banners.
2. **History:** Completed and cancelled orders from the latest 50 loaded orders, with loaded-window count and total summary.
3. **Branch:** Connection mode (Demo vs Live API), tenant slug, branch ID, loaded order count, refresh action, and required `EXPO_PUBLIC_*` setup guidance (never displays access tokens).

### Follow-on screens for future design exploration

- **Order detail:** item list/quantities, customer-provided fulfillment information (only if the API exposes it), payment summary, and status timeline.
- **Products / availability:** catalog lookup and branch stock availability (add tab only once implemented).
- **Staff / settings:** branch switching, account, help, connectivity, and sign-out.
- Avoid designing analytics, payment capture, or staff administration as if they already exist; those are outside this fulfillment slice.

## Key states to design

- First load / refresh in progress; avoid replacing usable content with a blank screen.
- No orders at all, no orders for a selected filter, and no search matches (distinct copy/actions).
- API error with an explicit retry action; distinguish demo mode from a live connection.
- Pending, confirmed, processing, ready-for-pickup, dispatched, completed, and cancelled (terminal state; cancellation action is not currently implemented in the UI).
- Handover code lifecycle: code appears only after pickup readiness/delivery dispatch, is valid for 30 minutes, is entered during final handover, is one-time, and needs explicit expired/invalid/success states.
- Handover code entry: six digits, numeric keyboard, disabled action until complete, clear validation feedback, and post-success confirmation.
- Long order number / large amount, older order, multiple simultaneous new orders, small phone width, and larger text settings.

## Visual direction to research

Aim for calm, trustworthy retail operations software rather than a consumer marketplace. Use warm off-white canvas, deep ink typography, restrained green/teal action color, and semantic status colors with text labels (never color alone). Keep cards compact but breathable, use consistent spacing and strong hierarchy, and reserve high-emphasis color for the next action and genuinely urgent work. Prefer native-feeling mobile patterns, clear touch targets, and persistent primary navigation only when each destination is real.

### Reference-search phrases

- `mobile retail order fulfillment app dashboard`
- `merchant order management mobile app order queue`
- `dark store picker order workflow mobile UI`
- `Shopify mobile orders dashboard fulfillment`
- `Square merchant orders mobile app`
- `mobile operations app status chips empty state accessibility`

Use references to study hierarchy, scan speed, cards, and state communication—not to copy a brand, layout, or proprietary assets. Compare at least one small-screen and one high-density order-queue example.

## Interaction and accessibility requirements

- One obvious primary action per order; ask for confirmation only when the action is genuinely destructive or irreversible.
- Keep status names readable and consistent with backend state; pair status color with text.
- Minimum comfortable touch area around 44×44 points; support screen readers and accessible labels.
- Use locale-aware money formatting and show currency. Never imply an unpaid/COD order is paid.
- Search and filters should compose and provide a clear empty state. Refresh should be available without losing the selected filter/query.
- Protect against duplicate taps while a transition is in flight and show success/error feedback.
- Do not display real customer personal data unless the API returns it and the screen needs it for fulfillment.

## Design-system tokens

Authoritative tokens and anti-AI-slop rules live in [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md). Summary:

- **Canvas:** `#F5F6F4`; **surface:** `#FFFFFF`; **sunken:** `#ECEFEB`; **ink:** `#141A18`; **muted:** `#66726D`.
- **Primary:** `#0F6A56`; **pressed:** `#0B5242`; **soft:** `#E8F3F0`; **border:** `#E1E5E2`.
- **Pending:** `#8A5300` on `#FDF4E3`; **active:** `#0F6A56` on `#E8F3F0`; **ready/dispatched:** `#1D4F91` on `#ECF3FC`; **completed:** `#1D6B3C` on `#EAF6EE`; **cancelled/error:** `#A62C22` on `#FDF0EE`.
- Use a 4/8pt spacing rhythm, 8–16pt radii, `tabular-nums` for order numbers/timers/amounts/codes, zero-dependency geometric icons, and surface contrast over nested borders.

## Implementation map

- `apps/merchant-app/App.tsx` — 3-tab fulfillment workspace (`Queue`, `History`, `Branch`).
- `apps/merchant-app/src/theme.ts` — shared color, spacing, radius, and `tabular` tokens.
- `apps/merchant-app/src/components/Icons.tsx` — zero-dependency geometric RN icon primitives.
- `apps/merchant-app/src/components/StatusBadge.tsx` — semantic status labels and dots.
- `apps/merchant-app/src/api.ts` — API client supporting `transitionOrder` with optional `handoverCode` and `reason`.
- `apps/merchant-app/tsconfig.json` — strict TypeScript checks (`strict: true`, `noUncheckedIndexedAccess: true`).
