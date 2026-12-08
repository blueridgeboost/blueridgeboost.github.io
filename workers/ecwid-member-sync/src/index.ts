/**
 * ecwid-member-sync — Cloudflare Worker
 *
 * Reconciles Ecwid "Maker Lab — Classes Included" customer-group membership
 * against the authoritative /subscriptions API. Members in this group get
 * 100% off All Classes via the ONLINE promotion created in Phase 1.
 *
 * Two entry points:
 *   • scheduled() — Cron (every 2 min): poll /subscriptions?updatedFrom=NOW-N
 *       and assign / revert customerGroupId per customer.
 *   • fetch()     — Optional POST handler for Ecwid order.created webhooks
 *       that re-runs the same logic for the touched customer immediately.
 *       HMAC-SHA256 verification per Ecwid's webhook signing spec.
 *
 * Guardrails (hard-coded):
 *   • Never overwrite customers currently in Owner (24921001) or Free (25189501).
 *   • Only revert to group 0 (General) if the customer currently holds the
 *     Maker Lab group — never clobber another group's assignment.
 *   • Only ACTIVE subscriptions count. CANCELLED, LAST_CHARGE_FAILED, and
 *     REQUIRES_PAYMENT_CONFIRMATION all count as "inactive" for class eligibility.
 */

export interface Env {
  ECWID_STORE_ID: string;
  ECWID_REST_SECRET: string;          // wrangler secret
  ECWID_WEBHOOK_SECRET: string;       // wrangler secret (custom app's client_secret)
  ELIGIBLE_PRODUCT_IDS: string;       // CSV of class-hour Maker Lab product ids
  MAKER_LAB_GROUP_ID: string;         // new group id from Phase 1 mutation 5
  RECONCILE_WINDOW_MIN: string;       // look-back minutes for the poll
  LOG_LEVEL?: string;                 // "debug" | "info" | "warn" | "error"
}

// ── Ecwid customer groups we never overwrite ────────────────────────────────
const PROTECTED_GROUP_IDS = new Set<number>([
  24921001,  // Owner
  25189501,  // Free
]);

// Which subscription statuses mean "this subscription currently entitles the
// customer to $0 classes." Everything else is treated as inactive.
const ACTIVE_STATUSES = new Set<string>(["ACTIVE"]);

// ── Types (minimal shapes we care about) ────────────────────────────────────
// Field names match the live /subscriptions schema (verified against store
// 106136041): `subscriptionId` (not `id`), `statusUpdated` (not `updated`).
interface EcwidSubscription {
  subscriptionId: number;
  customerId: number;
  productId: number;
  status: "ACTIVE" | "CANCELLED" | "LAST_CHARGE_FAILED" | "REQUIRES_PAYMENT_CONFIRMATION" | string;
  statusUpdated?: string;
  created?: string;
  cancelled?: string;
  nextCharge?: string;
}
interface EcwidSubscriptionsPage {
  items: EcwidSubscription[];
  total?: number;
  count?: number;
  offset?: number;
  limit?: number;
}
interface EcwidCustomer {
  id: number;
  email?: string;
  customerGroupId?: number;
}

// ── Entry points ────────────────────────────────────────────────────────────
export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(reconcile(env).catch((err) => log(env, "error", "reconcile failed", err)));
  },

  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === "GET") {
      return new Response("ecwid-member-sync OK", { status: 200 });
    }
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    // Verify Ecwid webhook signature BEFORE reading the body a second time.
    const raw = await request.text();
    const sig = request.headers.get("X-Ecwid-Webhook-Signature") || "";
    const ok = await verifyEcwidSignature(sig, raw, env.ECWID_WEBHOOK_SECRET);
    if (!ok) {
      log(env, "warn", "rejected: bad webhook signature");
      return new Response("bad signature", { status: 401 });
    }

    let body: { eventType?: string; entityId?: number; data?: { customerId?: number } };
    try {
      body = JSON.parse(raw);
    } catch {
      return new Response("bad json", { status: 400 });
    }

    // We only handle order.created for instant-tagging; everything else is a no-op.
    if (body.eventType === "order.created") {
      const customerId = body.data?.customerId;
      if (customerId) {
        ctx.waitUntil(
          reconcileSingleCustomer(customerId, env).catch((err) =>
            log(env, "error", `reconcile customer ${customerId} failed`, err),
          ),
        );
      }
    }
    // Always 200 so Ecwid doesn't retry on our business-logic no-ops.
    return new Response("ok", { status: 200 });
  },
};

// ── Core reconciliation ─────────────────────────────────────────────────────

/**
 * Poll /subscriptions for subs that changed in the last RECONCILE_WINDOW_MIN,
 * group by customer, and bring each customer's customerGroupId in sync with
 * their current eligibility.
 */
async function reconcile(env: Env): Promise<void> {
  const eligibleProducts = parseIdList(env.ELIGIBLE_PRODUCT_IDS);
  if (eligibleProducts.size === 0) {
    log(env, "warn", "ELIGIBLE_PRODUCT_IDS empty — nothing to reconcile");
    return;
  }
  const windowMin = parseInt(env.RECONCILE_WINDOW_MIN || "10", 10);
  const since = new Date(Date.now() - windowMin * 60_000)
    .toISOString()
    .replace("T", " ")
    .replace(/\.\d+Z$/, " +0000");

  const subs = await fetchAllSubscriptions(env, since);
  log(env, "debug", `fetched ${subs.length} subs since ${since}`);

  // Group touched customers so we only PUT once per customer per tick.
  const touchedCustomerIds = new Set<number>();
  for (const s of subs) touchedCustomerIds.add(s.customerId);
  log(env, "debug", `${touchedCustomerIds.size} unique customers to reconcile`);

  for (const customerId of touchedCustomerIds) {
    try {
      await reconcileSingleCustomer(customerId, env, eligibleProducts);
    } catch (err) {
      log(env, "error", `customer ${customerId} failed`, err);
    }
  }
}

async function reconcileSingleCustomer(
  customerId: number,
  env: Env,
  cachedEligible?: Set<number>,
): Promise<void> {
  const eligibleProducts = cachedEligible ?? parseIdList(env.ELIGIBLE_PRODUCT_IDS);
  const targetGroupId = parseInt(env.MAKER_LAB_GROUP_ID, 10);
  if (!Number.isFinite(targetGroupId) || targetGroupId <= 0) {
    log(env, "error", `MAKER_LAB_GROUP_ID not set correctly (${env.MAKER_LAB_GROUP_ID})`);
    return;
  }

  // 1. Pull the customer's current group.
  const customer = await ecwidGet<EcwidCustomer>(env, `/customers/${customerId}`);
  if (!customer) {
    log(env, "warn", `customer ${customerId} not found`);
    return;
  }
  const currentGroup = customer.customerGroupId ?? 0;

  // 2. Never touch a protected group.
  if (PROTECTED_GROUP_IDS.has(currentGroup)) {
    log(env, "debug", `skip ${customerId}: in protected group ${currentGroup}`);
    return;
  }

  // 3. Ask Ecwid for this customer's ACTIVE subscriptions and see if any
  //    product is in the class-eligible set.
  const customerSubs = await fetchCustomerSubscriptions(env, customerId);
  const activeEligible = customerSubs.some(
    (s) => ACTIVE_STATUSES.has(s.status) && eligibleProducts.has(s.productId),
  );

  // 4. Compute the desired group.
  //    • Active eligible → put them in the Maker Lab group.
  //    • Not active eligible AND they're currently IN the Maker Lab group
  //      → revert to 0 (General). Otherwise leave them alone (another
  //      group's assignment is not ours to clobber).
  let desiredGroup: number | null = null;
  if (activeEligible && currentGroup !== targetGroupId) {
    desiredGroup = targetGroupId;
  } else if (!activeEligible && currentGroup === targetGroupId) {
    desiredGroup = 0;
  }

  if (desiredGroup === null) {
    log(env, "debug", `no change for ${customerId} (group=${currentGroup}, eligible=${activeEligible})`);
    return;
  }

  // 5. PUT the new group.
  await ecwidPut(env, `/customers/${customerId}`, { customerGroupId: desiredGroup });
  log(env, "info", `customer ${customerId}: ${currentGroup} → ${desiredGroup}`);
}

// ── Ecwid REST helpers ──────────────────────────────────────────────────────

async function fetchAllSubscriptions(env: Env, updatedFrom: string): Promise<EcwidSubscription[]> {
  const items: EcwidSubscription[] = [];
  let offset = 0;
  const pageSize = 100;
  // Cheap paging — in steady state the delta is tiny.
  for (let page = 0; page < 20; page++) {
    const url =
      `/subscriptions` +
      `?limit=${pageSize}` +
      `&offset=${offset}` +
      `&updatedFrom=${encodeURIComponent(updatedFrom)}` +
      `&responseFields=items(subscriptionId,customerId,productId,status,statusUpdated),total,count`;
    const data = await ecwidGet<EcwidSubscriptionsPage>(env, url);
    if (!data || !data.items || data.items.length === 0) break;
    items.push(...data.items);
    if (data.items.length < pageSize) break;
    offset += pageSize;
  }
  return items;
}

/**
 * Fetch ALL subscriptions for one customer (not time-sliced). Critical for
 * the multi-child case: a parent who cancels one child's sub while another
 * child's sub is still ACTIVE must stay in the Maker Lab group. The poll's
 * updatedFrom window only tells us WHICH customers to re-check — the
 * eligibility decision itself always reads the full subscription list.
 */
async function fetchCustomerSubscriptions(env: Env, customerId: number): Promise<EcwidSubscription[]> {
  const url =
    `/subscriptions` +
    `?customerId=${customerId}` +
    `&limit=100` +
    `&responseFields=items(subscriptionId,customerId,productId,status)`;
  const data = await ecwidGet<EcwidSubscriptionsPage>(env, url);
  return data?.items ?? [];
}

async function ecwidGet<T>(env: Env, path: string): Promise<T | null> {
  const r = await fetch(`https://app.ecwid.com/api/v3/${env.ECWID_STORE_ID}${path}`, {
    headers: { Authorization: `Bearer ${env.ECWID_REST_SECRET}` },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Ecwid GET ${path} → ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()) as T;
}

async function ecwidPut(env: Env, path: string, body: unknown): Promise<void> {
  const r = await fetch(`https://app.ecwid.com/api/v3/${env.ECWID_STORE_ID}${path}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${env.ECWID_REST_SECRET}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Ecwid PUT ${path} → ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

// ── Webhook signature verification ──────────────────────────────────────────
// Ecwid signs webhooks as: base64(HMAC_SHA256(`${eventCreated}.${eventId}`, client_secret)).
// The signature header is `X-Ecwid-Webhook-Signature`.

async function verifyEcwidSignature(sig: string, raw: string, secret: string): Promise<boolean> {
  if (!sig || !secret || !raw) return false;
  let body: { eventCreated?: number; eventId?: string | number };
  try {
    body = JSON.parse(raw);
  } catch {
    return false;
  }
  if (body.eventCreated == null || body.eventId == null) return false;

  const message = `${body.eventCreated}.${body.eventId}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const macBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  const expected = bufToBase64(macBuf);

  return timingSafeEqual(expected, sig);
}

function bufToBase64(buf: ArrayBuffer): string {
  // Workers runtime has btoa + Uint8Array but no Buffer.
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ── Misc helpers ────────────────────────────────────────────────────────────

function parseIdList(csv: string): Set<number> {
  const out = new Set<number>();
  for (const part of (csv || "").split(",")) {
    const n = parseInt(part.trim(), 10);
    if (Number.isFinite(n) && n > 0) out.add(n);
  }
  return out;
}

const LEVELS = ["debug", "info", "warn", "error"] as const;
function log(env: Env, level: (typeof LEVELS)[number], msg: string, extra?: unknown): void {
  const threshold = LEVELS.indexOf((env.LOG_LEVEL as (typeof LEVELS)[number]) || "info");
  if (LEVELS.indexOf(level) < threshold) return;
  const line = `[ecwid-member-sync][${level}] ${msg}`;
  if (extra !== undefined) {
    // eslint-disable-next-line no-console
    console.log(line, extra);
  } else {
    // eslint-disable-next-line no-console
    console.log(line);
  }
}
