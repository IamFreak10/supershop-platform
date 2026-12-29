# SuperShop Design System — Modern Neighborhood Grocer Ledger

A human-crafted, timeless + modern retail design system blending the **classic warmth and permanence** of print receipts, Stripe Press, Muji, and Daylesford with the **ultra-modern speed and operational clarity** of Blinkit/Zepto, Picnic, Apple Live Activities, Shopify Polaris, Square POS, and Linear.

## Core Direction

Calm, trustworthy neighborhood retail software — **not** generic AI SaaS boilerplate or noisy discount-ad marketplaces.

### Explicitly Forbidden Patterns

- Mesh gradients, purple/violet/cyan accents, or glowing buttons.
- Card-in-card nesting (borders around every section and sub-box).
- Sponsored ad clutter or shouty discount popups.
- Tiny uppercase tracked-out overline fluff (`YOUR STORE`, `TODAY AT A GLANCE`).
- Decorative marketing tips, sparkle icons, or fake notification dots.
- Emoji placeholders for product imagery or UI iconography.
- Dead navigation tabs or fake dropdown chevrons for unimplemented features.
- Live map widgets before courier location actually exists (use milestone steppers).

## Color Tokens (Warm Paper + Heritage Grocer Green)

Surface contrast and `1px` hairline rules separate sections without drop-shadow soup.

| Token            | Value     | Usage                                            |
| ---------------- | --------- | ------------------------------------------------ |
| `canvas`         | `#F8F6F1` | Warm paper app background                        |
| `surface`        | `#FFFFFF` | Primary cards, receipts, sheets, navigation bars |
| `surfaceSunken`  | `#EFECE6` | Input wells, media backdrops, neutral chips      |
| `surfaceSubtle`  | `#FBF9F5` | Expanded drawer / subtle inset surface           |
| `ink`            | `#161917` | Primary charcoal-espresso text and totals        |
| `inkSecondary`   | `#464A45` | Supporting body text                             |
| `inkMuted`       | `#63605A` | Metadata, timestamps, placeholders (AA contrast) |
| `border`         | `#E2DDD4` | Hairline structural dividers                     |
| `borderStrong`   | `#CCC5B9` | Input focus / unselected controls                |
| `primary`        | `#0F6A56` | Heritage grocer green — single brand accent      |
| `primaryPressed` | `#0B5242` | Pressed button state                             |
| `primarySoft`    | `#E6F2EE` | Active chip / badge surface                      |
| `terracotta`     | `#8C3B26` | Restrained sale / discount tag accent            |
| `terracottaBg`   | `#FBF0EC` | Discount surface                                 |

### Semantic Status Tokens (always paired with text labels)

| State                               | Text      | Surface   |
| ----------------------------------- | --------- | --------- |
| Pending / Demo                      | `#8A5300` | `#FDF4E3` |
| Active (`confirmed` / `processing`) | `#0F6A56` | `#E6F2EE` |
| Ready / Dispatched                  | `#1D4F91` | `#ECF3FC` |
| Completed                           | `#1D6B3C` | `#EAF6EE` |
| Cancelled / Error                   | `#A62C22` | `#FDF0EE` |

## Typography, Bilingual Harmony & Numeric Precision

- **Customer Storefront & Mobile Display Titles:** Optical editorial serif (`'Newsreader', 'Iowan Old Style', 'Palatino Linotype', Georgia, serif` on web; platform serif on RN), weights `500–600`, tight `-0.02em` tracking. Never force serif onto dense tables or small POS controls.
- **UI, Body & Merchant App:** Neutral precision sans (`'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`) for zero-ego scan speed.
- **Bangla Script Companion:** Pair with `'Noto Sans Bengali', 'Hind Siliguri', sans-serif` with generous line-height (`>= 1.4`) so mixed English/Bangla product titles stay optically aligned.
- **Radii:** `6 pt` crisp print discipline on tags/hairline receipts/inputs; `12–16 pt` soft modern radii on cards, sheets, and floating live pills; `999 pt` pills for chips/badges.
- **Spacing scale:** 4 / 8 / 12 / 16 / 20 / 24 / 32 pt.
- **Tabular figures:** Always apply `fontVariant: ['tabular-nums']` / `font-variant-numeric: tabular-nums` to order numbers, timers, KPI counts, prices, unit prices, and 6-digit handover codes.

## Signature UI/UX Patterns

1. **Inline Morphing Stepper + Sticky Thumb Dock** _(Blinkit/Zepto)_: `Add` morphs inline into `– qty +`; sticky bottom dock tracks count and tabular total.
2. **Active-Order Floating Live Pill** _(Apple Live Activities / DoorDash)_: When a customer has an active non-terminal order, float one compact glanceable pill on Shop/Home linking directly to the timestamped order timeline.
3. **Perforated Receipt Summary & Handover Ticket** _(Stripe Press / print receipt)_: Dashed hairline dividers, notched ticket side cutouts, double-ruled grand total, unit pricing context, and a calm handover-pass card (never persist or invent raw one-time codes client-side).
4. **Grouped Triage Alerts Inbox** _(Linear)_: Group order alerts by `Today` / `Yesterday` / `Earlier` with quiet `6px` unread dots; support keyboard traversal (`J`/`K`, `Enter`, `U`) on desktop web.
5. **Compact/Comfortable Density Queue + Sticky Next** _(Shopify Polaris / Square POS)_: Merchant fulfillment queue supports switching between comfortable cards and dense `56–64px` single-scanline rows, plus optional auto-advance (`Sticky Next`) after completing an order transition.

## Interaction & Accessibility Standards

- Minimum **44×44 pt** touch targets on all interactive controls (including compact rows via generous hit-slop/height).
- Explicit `accessibilityRole`, `accessibilityLabel`, `accessibilityState` / `aria-*`, and focus-visible rings on controls.
- Respect `prefers-reduced-motion` on web transitions.
- One clear primary action per order card or screen; destructive actions (reject/cancel) require inline confirmation.
- Preserve filters/queries across refresh; show distinct empty states for empty queue, empty filter, and zero search matches.
- Never claim an order is paid unless `paymentStatus === 'paid'`.
- Always distinguish **Demo mode** clearly from live API connections.
