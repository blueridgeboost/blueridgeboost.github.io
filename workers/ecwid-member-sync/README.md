# ecwid-member-sync

Cloudflare Worker that keeps the Ecwid customer group **"Maker Lab — Classes Included"** in sync with active Maker Lab subscribers (store `106136041`). Members in that group get 100% off any class under `Classes` (`210068751`) via the ONLINE promotion created in Phase 1.

Ecwid does **not** emit `subscription.*` webhook events, so the primary trigger is a 2-minute cron that polls `GET /subscriptions?updatedFrom=NOW-N`. An optional `fetch()` handler accepts `order.created` webhooks (HMAC-verified) for instant tagging after an initial subscription purchase.

## Prerequisites

Before deploying:

1. **Phase 1 Ecwid mutations are complete** — you have the new product IDs (Core Robotics / Plus Robotics / Homeschool Plan — NOT Open Workshop) and the new customer group ID.
2. In Ecwid admin, **Settings → General → "Status for new orders with zero total" = Paid** so $0 member checkouts settle as paid immediately.
3. You have an Ecwid **custom app** (not just the REST token). Your app's `client_secret` is what signs webhook payloads.

## Env vars

Configured in `wrangler.toml`:

| Var | Example | Notes |
|---|---|---|
| `ECWID_STORE_ID` | `106136041` | public |
| `ELIGIBLE_PRODUCT_IDS` | `12345,67890,34567` | CSV of class-eligible subscription product IDs (Core Robotics / Plus Robotics / Homeschool only) |
| `MAKER_LAB_GROUP_ID` | `26800001` | New customer group from Phase 1 mutation 5 |
| `RECONCILE_WINDOW_MIN` | `10` | How far back `updatedFrom` looks each tick. Larger window = slightly more subrequests but survives transient misses |
| `LOG_LEVEL` | `debug` \| `info` | Drop to `info` after rollout |

Secrets (set via `wrangler secret put`, **never** in `wrangler.toml`):

```bash
cd workers/ecwid-member-sync
npx wrangler secret put ECWID_REST_SECRET
npx wrangler secret put ECWID_WEBHOOK_SECRET
```

- `ECWID_REST_SECRET` → the store's REST API token (same value already in `.env` on the dev machine)
- `ECWID_WEBHOOK_SECRET` → your custom app's `client_secret` (from the Ecwid Developers Portal). Only needed if you enable the optional `fetch()` webhook handler.

## Deploy

```bash
cd workers/ecwid-member-sync
npm install
npx wrangler login              # one-time
npx wrangler deploy
npx wrangler tail               # stream logs
```

## Cron schedule

Default: `*/2 * * * *` (every 2 minutes). Change in `wrangler.toml` → `[triggers] crons`. Each tick:

1. `GET /subscriptions?updatedFrom=NOW-RECONCILE_WINDOW_MIN` — fetch changed subs
2. Group by `customerId`
3. For each customer:
   - If current `customerGroupId` ∈ `{Owner, Free}` → **skip** (protected groups).
   - Fetch their full subscription list (`GET /subscriptions?customer=<id>`).
   - If any sub is `ACTIVE` AND its `productId ∈ ELIGIBLE_PRODUCT_IDS` → set `customerGroupId = MAKER_LAB_GROUP_ID`.
   - Else if customer currently holds `MAKER_LAB_GROUP_ID` → revert to `0` (General). Any other current group is left alone.

## Optional: order.created webhook

To enable instant tagging on first subscription purchase without waiting up to 2 minutes:

1. Register your custom app in the Ecwid Developers Portal and point its webhook URL at this worker's HTTPS endpoint (`https://ecwid-member-sync.<your-subdomain>.workers.dev`).
2. Subscribe to `order.created`.
3. Email `ec.apps@lightspeedhq.com` to have the webhook registration approved (per Ecwid's current process — no self-serve).
4. Deploy the worker. The `fetch()` handler validates `X-Ecwid-Webhook-Signature` as `base64(HMAC_SHA256("${eventCreated}.${eventId}", client_secret))` and re-runs the reconciliation for just the touched customer.

## Local dev

```bash
cd workers/ecwid-member-sync
npx wrangler dev
# Then POST a signed webhook payload to http://127.0.0.1:8787/
# or wait for the cron tick (wrangler dev fires the cron schedule).
```

## Guardrails

Hard-coded in `src/index.ts`:

- **Protected groups** — `Owner` (`24921001`) and `Free` (`25189501`) are never overwritten.
- **Non-destructive reverts** — the worker only reverts to `0` (General) when a customer currently holds `MAKER_LAB_GROUP_ID`. Any other group assignment is left intact.
- **ACTIVE only** — `CANCELLED`, `LAST_CHARGE_FAILED`, `REQUIRES_PAYMENT_CONFIRMATION` all count as inactive for class eligibility, so a pending or failed sub does NOT grant $0 classes.

## Why this exists

Ecwid supports customer-group-gated promotions (`triggers.customerGroups: [...]`) but does not natively tag customers based on their subscription status. This worker closes that gap for the Maker Lab → $0 class flow. If Ecwid ever adds a native subscription-to-group mapping, retire this worker.
