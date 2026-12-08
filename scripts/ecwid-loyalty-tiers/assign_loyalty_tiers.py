#!/usr/bin/env python3
"""
Ecwid Loyalty Tier Assignment — one-time backfill
==================================================

For store 106136041, this script:

  1. Creates the three loyalty customer groups if they don't exist.
  2. Sums each customer's PAID order totals from the last 12 months
     (net of refunds), keyed by normalized email.
  3. Assigns every qualifying email to the right loyalty group,
     creating an Ecwid customer record for past guest checkouts.

Safe defaults:
  - DRY_RUN=true  → prints every decision, mutates nothing
  - NEVER_DOWNGRADE=true → an existing higher tier is never pushed down
  - Owner (24921001) and Free (25189501) customer groups are never touched

Usage:
  export ECWID_STORE_ID=106136041
  export ECWID_REST_SECRET=<token>
  python3 assign_loyalty_tiers.py             # dry run (safe)
  DRY_RUN=false python3 assign_loyalty_tiers.py   # really apply
"""

from __future__ import annotations

import csv
import os
import sys
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Iterator, Optional

import requests


# ── Configuration ────────────────────────────────────────────────────────────

STORE_ID = os.getenv("ECWID_STORE_ID", "106136041")
TOKEN = os.getenv("ECWID_REST_SECRET", "")
DRY_RUN = os.getenv("DRY_RUN", "true").strip().lower() != "false"

NEVER_DOWNGRADE = True
CREATE_MISSING_ACCOUNTS = True

# One-time clean-sync mode: when SYNC_LOYALTY=true, the script PRUNES customers
# currently in a loyalty group who no longer meet any threshold (sets them back
# to customerGroupId=0), AND lets downgrades happen (overrides NEVER_DOWNGRADE).
# Use this during a threshold change or migration. Default is false for safe
# recurring runs.
SYNC_LOYALTY = os.getenv("SYNC_LOYALTY", "false").strip().lower() == "true"

# Loyalty tiers — (group_name, min_12mo_spend_usd), lowest → highest.
# Thresholds reflect the most recent spec. Edit these three numbers if the
# business rule changes; no other part of the script needs touching.
LOYALTY_TIERS: list[tuple[str, float]] = [
    ("Explorer - 3% Off",     750.0),
    ("Builder - 9% Off",    1_500.0),
    ("Innovator - 15% Off", 2_500.0),
]

# Rolling 12-month window for "last 12 months of spend".
WINDOW_DAYS = 365

# Optional CSV of external (non-Ecwid) spend to fold into Path B totals, e.g.
# QuickBooks birthday-party invoices. Columns: email,amount,date.
# If the file doesn't exist, this step is silently skipped.
EXTERNAL_SPEND_CSV = os.getenv(
    "EXTERNAL_SPEND_CSV",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "external_spend.csv"),
)

# Customer groups we must never overwrite, no matter what.
PROTECTED_GROUP_IDS: set[int] = {
    24921001,  # Owner
    25189501,  # Free
}

# REST plumbing
BASE = f"https://app.ecwid.com/api/v3/{STORE_ID}"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}
PAGE_SIZE = 100
RETRY_STATUSES = (429, 500, 502, 503, 504)
MAX_RETRIES = 5


# ── HTTP with backoff ────────────────────────────────────────────────────────

def _request(method: str, path: str, **kwargs) -> requests.Response:
    url = f"{BASE}{path}" if path.startswith("/") else f"{BASE}/{path}"
    for attempt in range(MAX_RETRIES):
        r = requests.request(method, url, headers=HEADERS, timeout=30, **kwargs)
        if r.status_code not in RETRY_STATUSES:
            return r
        wait = 1.5 ** attempt
        print(
            f"  ! {r.status_code} on {method} {path} — retry in {wait:.1f}s",
            file=sys.stderr,
        )
        time.sleep(wait)
    return r


def api_get(path: str, **params) -> dict:
    r = _request("GET", path, params=params or None)
    if not r.ok:
        raise RuntimeError(f"GET {path} → {r.status_code}: {r.text[:300]}")
    return r.json()


def api_post(path: str, body: dict) -> dict:
    r = _request("POST", path, json=body)
    if not r.ok:
        raise RuntimeError(f"POST {path} → {r.status_code}: {r.text[:300]}")
    return r.json()


def api_put(path: str, body: dict) -> dict:
    r = _request("PUT", path, json=body)
    if not r.ok:
        raise RuntimeError(f"PUT {path} → {r.status_code}: {r.text[:300]}")
    return r.json() if r.content else {}


def paginate(path: str, **extra) -> Iterator[dict]:
    offset = 0
    while True:
        page = api_get(path, limit=PAGE_SIZE, offset=offset, **extra)
        items = page.get("items", [])
        if not items:
            return
        yield from items
        if len(items) < PAGE_SIZE:
            return
        offset += PAGE_SIZE


# ── Utilities ────────────────────────────────────────────────────────────────

def norm_email(e: str) -> str:
    return (e or "").strip().lower()


def load_external_spend() -> dict[str, float]:
    """Read optional external_spend.csv (columns: email, amount, date) and sum
    amounts by normalized email over the same 12-month window as Ecwid orders.
    Returns {} if the file doesn't exist."""
    path = EXTERNAL_SPEND_CSV
    if not os.path.exists(path):
        return {}
    cutoff = datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS)
    totals: dict[str, float] = defaultdict(float)
    skipped = 0
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            email = norm_email(row.get("email") or "")
            if not email:
                skipped += 1
                continue
            try:
                amount = float(row.get("amount") or 0)
            except ValueError:
                skipped += 1
                continue
            dt = _parse_csv_date(row.get("date") or "")
            if dt is None or dt < cutoff:
                skipped += 1
                continue
            totals[email] += amount
    print(f"  + external spend loaded from {path}: "
          f"{len(totals)} email(s), {skipped} row(s) skipped")
    return dict(totals)


def _parse_csv_date(s: str) -> Optional[datetime]:
    s = (s or "").strip()
    if not s:
        return None
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def parse_ecwid_date(s) -> Optional[datetime]:
    """Ecwid returns dates as unix int/float or strings like
    '2026-10-15 14:30:00 +0000'. Normalise to tz-aware UTC."""
    if s is None or s == "":
        return None
    if isinstance(s, (int, float)):
        try:
            return datetime.fromtimestamp(float(s), tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    s = str(s).strip()
    normalised = s[:-1] + "+0000" if s.endswith("Z") else s
    for fmt in ("%Y-%m-%d %H:%M:%S %z", "%Y-%m-%dT%H:%M:%S%z"):
        try:
            dt = datetime.strptime(normalised, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt
        except ValueError:
            continue
    return None


# ── Step 1: ensure loyalty groups exist ──────────────────────────────────────

def ensure_loyalty_groups() -> dict[str, int]:
    print("[1/4] Ensuring loyalty customer groups exist…")
    existing = api_get("/customer_groups", limit=100).get("items", [])
    by_name = {g["name"]: g["id"] for g in existing}
    out: dict[str, int] = {}
    for name, _ in LOYALTY_TIERS:
        if name in by_name:
            out[name] = by_name[name]
            print(f"  ✓ exists: {name} (id={by_name[name]})")
            continue
        if DRY_RUN:
            out[name] = -1  # placeholder so later dict lookups don't blow up
            print(f"  [DRY-RUN] would create: {name}")
        else:
            created = api_post("/customer_groups", {"name": name})
            out[name] = created["id"]
            print(f"  ✓ created: {name} (id={created['id']})")
    return out


# ── Step 2: aggregate 12-month spend by normalized email ─────────────────────

def compute_totals_by_email() -> tuple[dict[str, float], dict[str, dict], int]:
    print("[2/4] Summing 12-month PAID spend per email…")
    cutoff = datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS)
    totals: dict[str, float] = defaultdict(float)
    latest_billing: dict[str, dict] = {}
    n_in_window = 0

    for order in paginate("/orders", paymentStatus="PAID"):
        email = norm_email(order.get("email") or "")
        if not email:
            continue

        order_dt = parse_ecwid_date(order.get("createDate") or order.get("createTimestamp"))
        if not order_dt or order_dt < cutoff:
            continue
        n_in_window += 1

        # "Total spent" = what the customer was charged, minus any refund.
        # order.total already reflects all applied coupons/discounts.
        total = float(order.get("total") or 0)
        refunded = float(order.get("refundedAmount") or 0)
        net = max(0.0, total - refunded)
        totals[email] += net

        # Keep the most recent billing info so we can create a customer
        # record later if this email has none.
        bp = order.get("billingPerson") or {}
        prev = latest_billing.get(email)
        prev_dt = prev.get("_dt") if prev else None
        if not prev_dt or order_dt > prev_dt:
            latest_billing[email] = {
                "firstName": bp.get("firstName"),
                "lastName": bp.get("lastName"),
                "name": bp.get("name"),
                "phone": bp.get("phone"),
                "_dt": order_dt,
            }

    totals = {k: v for k, v in totals.items() if v > 0}
    print(
        f"  ✓ {n_in_window} PAID orders inside the 12-month window → "
        f"{len(totals)} distinct emails with any spend"
    )
    return dict(totals), latest_billing, n_in_window


# ── Step 3: index existing customers by normalized email ─────────────────────

def load_customers_by_email() -> dict[str, dict]:
    print("[3/4] Indexing existing Ecwid customers…")
    out: dict[str, dict] = {}
    for cust in paginate("/customers"):
        em = norm_email(cust.get("email") or "")
        if em:
            out[em] = cust
    print(f"  ✓ indexed {len(out)} customers")
    return out


# ── Step 4: decide + apply tier assignment per email ─────────────────────────

def tier_for_spend(spend: float) -> Optional[str]:
    """Highest tier name this 12-mo spend qualifies for, else None."""
    chosen: Optional[str] = None
    for name, threshold in LOYALTY_TIERS:  # already sorted low → high
        if spend >= threshold:
            chosen = name
    return chosen


def tier_index(name: Optional[str]) -> int:
    if not name:
        return -1
    for i, (n, _) in enumerate(LOYALTY_TIERS):
        if n == name:
            return i
    return -1


def apply_assignments(
    tier_ids: dict[str, int],
    totals: dict[str, float],
    customers_by_email: dict[str, dict],
    latest_billing: dict[str, dict],
) -> dict:
    print("[4/4] Deciding + applying group assignments…")
    id_to_name = {gid: n for n, gid in tier_ids.items()}
    stats: dict[str, int] = defaultdict(int)
    per_tier: dict[str, int] = defaultdict(int)

    # Biggest spenders first so the log scrolls top-down.
    ordered = sorted(totals.items(), key=lambda kv: -kv[1])

    for email, spend in ordered:
        earned = tier_for_spend(spend)
        if not earned:
            stats["below_threshold"] += 1
            continue

        earned_id = tier_ids.get(earned)
        cust = customers_by_email.get(email)
        trace = f"${spend:,.2f} → {earned}"

        if cust is None:
            # Guest checkout email — no customer record yet.
            if not CREATE_MISSING_ACCOUNTS:
                stats["skipped_no_account"] += 1
                print(f"  ∅ skip no acct: {email} | {trace}")
                continue

            bp = latest_billing.get(email, {})
            body: dict = {"email": email}
            full_name = " ".join(
                b for b in [bp.get("firstName") or "", bp.get("lastName") or ""] if b
            ).strip() or (bp.get("name") or "")
            billing: dict = {}
            if full_name:
                billing["name"] = full_name
            if bp.get("phone"):
                billing["phone"] = bp["phone"]
            if billing:
                body["billingPerson"] = billing

            if DRY_RUN:
                stats["would_create"] += 1
                per_tier[earned] += 1
                print(f"  [DRY-RUN] create+assign: {email} | {trace}")
                continue

            body["customerGroupId"] = earned_id
            created = api_post("/customers", body)
            stats["created"] += 1
            per_tier[earned] += 1
            print(f"  ✓ created: {email} id={created.get('id')} | {trace}")
            continue

        # Existing customer.
        current_group = cust.get("customerGroupId") or 0

        if current_group in PROTECTED_GROUP_IDS:
            stats["protected"] += 1
            continue

        if current_group == earned_id:
            stats["already_correct"] += 1
            per_tier[earned] += 1
            continue

        current_name = id_to_name.get(current_group)
        if NEVER_DOWNGRADE and not SYNC_LOYALTY and tier_index(current_name) > tier_index(earned):
            stats["preserved_higher"] += 1
            per_tier[current_name or "(other)"] += 1
            print(
                f"  = preserved higher: {email} id={cust['id']} "
                f"(current={current_name}) | {trace}"
            )
            continue

        if DRY_RUN:
            stats["would_update"] += 1
            per_tier[earned] += 1
            print(
                f"  [DRY-RUN] update: {email} id={cust['id']} "
                f"{current_group}→{earned_id} | {trace}"
            )
            continue

        api_put(f"/customers/{cust['id']}", {"customerGroupId": earned_id})
        stats["updated"] += 1
        per_tier[earned] += 1
        print(f"  ✓ updated: {email} id={cust['id']} → {earned} | {trace}")

    if SYNC_LOYALTY:
        loyalty_group_ids = set(tier_ids.values())
        qualifying_emails = set(totals.keys())
        for em, cust in customers_by_email.items():
            gid = cust.get("customerGroupId") or 0
            if gid not in loyalty_group_ids:
                continue
            if em in qualifying_emails:
                continue
            if gid in PROTECTED_GROUP_IDS:
                continue
            if DRY_RUN:
                stats["would_prune"] += 1
                print(f"  [DRY-RUN] prune: {em} id={cust['id']} "
                      f"was-in={id_to_name.get(gid)} no-longer-qualifies")
                continue
            api_put(f"/customers/{cust['id']}", {"customerGroupId": 0})
            stats["pruned"] += 1
            print(f"  - pruned: {em} id={cust['id']} "
                  f"was-in={id_to_name.get(gid)} -> General")

    return {"stats": dict(stats), "per_tier": dict(per_tier)}


# ── main ──────────────────────────────────────────────────────────────────

def main() -> int:
    if not TOKEN:
        print("ERROR: ECWID_REST_SECRET env var not set", file=sys.stderr)
        return 2

    print("=" * 72)
    print(f"Ecwid Loyalty Tier Assignment — store {STORE_ID}")
    print(
        f"  DRY_RUN={DRY_RUN}  NEVER_DOWNGRADE={NEVER_DOWNGRADE}  "
        f"CREATE_MISSING_ACCOUNTS={CREATE_MISSING_ACCOUNTS}"
    )
    print(f"  Window: last {WINDOW_DAYS} days of PAID orders (net of refunds)")
    print("  Tiers:")
    for name, threshold in LOYALTY_TIERS:
        print(f"    {name}: ≥ ${threshold:,.0f}")
    print("=" * 72)

    tier_ids = ensure_loyalty_groups()
    totals, latest_billing, _ = compute_totals_by_email()
    external = load_external_spend()
    for em, amt in external.items():
        totals[em] = totals.get(em, 0.0) + amt
    customers_by_email = load_customers_by_email()
    result = apply_assignments(tier_ids, totals, customers_by_email, latest_billing)

    print()
    print("=" * 72)
    print("REPORT")
    print("=" * 72)
    for k in sorted(result["stats"].keys()):
        print(f"  {k}: {result['stats'][k]}")
    print()
    print("  Final per-tier count:")
    for name, _ in LOYALTY_TIERS:
        print(f"    {name}: {result['per_tier'].get(name, 0)}")
    print()
    if DRY_RUN:
        print("DRY RUN — no changes made. Re-run with DRY_RUN=false to apply.")
    else:
        print("Applied. Verify in Admin → My Customers → filter by group.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
