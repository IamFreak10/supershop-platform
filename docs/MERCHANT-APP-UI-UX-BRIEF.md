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

## Primary fulfillment journey

`Pending → Confirmed → Processing → Ready for pickup OR Dispatched → Completed`

- Pending: merchant can **Accept order**.
- Confirmed: merchant can **Start preparing** (API status: `processing`).
- Processing: pickup can be marked `ready_for_pickup`; delivery can be marked `dispatched`.
- Ready for pickup / dispatched: complete handover only after entering the valid six-digit code.
- Completed: read-only completed state.
- The API validates transitions and the handover credential. The client must not invent extra status transitions or treat local demo transitions as production behavior.

## Screen and information architecture

### Overview / order queue (current first slice)

- Branch selector/context, profile/notification affordance, friendly greeting.
- Today-at-a-glance metrics: new orders, in-progress orders, completed orders.
- Search by order number and quick filters: All, New, In progress, Ready.
- Order cards with order number, status, pickup/delivery, time since created, total/currency, payment state, and a clear expand/action affordance.
- Expanded order details expose the next valid action. Completion requires a six-digit code.
- Demo-mode indicator when API configuration is absent; live loading, retryable error, and meaningful empty states.

### Follow-on screens for future design exploration

- **Order detail:** item list/quantities, customer-provided fulfillment information (only if the API exposes it), payment summary, status timeline, and primary next action.
- **Products / availability:** catalog lookup and branch stock availability (not implemented in this slice).
- **More / settings:** account, branch, help, connectivity, and sign-out (not implemented in this slice).
- Avoid designing analytics, payment capture, or staff administration as if they already exist; those are outside this fulfillment slice.

## Key states to design

- First load / refresh in progress; avoid replacing usable content with a blank screen.
- No orders at all, no orders for a selected filter, and no search matches (distinct copy/actions).
- API error with an explicit retry action; distinguish demo mode from a live connection.
- Pending, confirmed, processing, ready-for-pickup, dispatched, completed.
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

## Suggested design-system tokens

- **Canvas:** `#F6F8F7`; **surface:** `#FFFFFF`; **ink:** `#172923`; **muted:** `#84928C`.
- **Primary:** `#13745E`; **primary-dark:** `#0F5F4C`; **border:** `#E8EEEA`.
- **Pending:** amber; **active:** teal; **ready/dispatched:** blue; **completed:** green. Meet contrast requirements in both text and controls.
- Use a 4/8-point spacing rhythm, 12–18-point card radii, and clear text styles (screen title, section title, body, metadata, status).

## AI UI-generation prompt starter

> Design a polished, accessible React Native mobile merchant operations app for SuperShop, a Bangladesh multi-tenant neighborhood-shop commerce platform. This is the branch staff's fulfillment dashboard, not the customer storefront. Optimize for a busy operator scanning and acting one-handed. Build a calm warm-neutral canvas with restrained deep teal actions, strong readable typography, compact order cards, text-labeled semantic status chips, and real loading/empty/error/demo states. The main screen needs branch context, daily order summary, searchable/filterable order queue, and an expanded order with exactly one valid next action. Fulfillment is Pending → Confirmed → Processing → Ready for pickup or Dispatched → Completed; completion requires a six-digit one-time customer handover code. Show amount plus currency and unpaid/COD state honestly. Use realistic sample data, no invented analytics or payment features, no copied brand assets, and include small-screen/responsive behavior. Deliver a screen map, component/token specification, interaction states, and implementation-ready mobile layouts.

## Implementation note

The strict TypeScript settings live in `apps/merchant-app/tsconfig.json`; they guide validation and do not define UI. The current visual implementation is in `apps/merchant-app/App.tsx`. This brief intentionally separates shipped workflow from future screens so AI-generated concepts remain grounded in actual product capability.
