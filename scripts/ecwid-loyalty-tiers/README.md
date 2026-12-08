# ecwid-loyalty-tiers

One-shot Python script that assigns Ecwid loyalty customer groups on store `106136041` based on each **household's** rolling 12-month PAID spend. A household is a set of emails pooled by shared billing address *and* shared billing name (minor spelling variations merged automatically; policy intentionally favors over-pooling so a legitimate family gets the right discount instead of being split). Also serves as the SSOT reference for the loyalty tier thresholds, group names, and 1-Day Camp SKU structure.

## Tier table (current, live)

| Group name | Public label | Path B threshold (12-mo PAID spend) |
|---|---|---|
| `Explorer - 3% Off`    | Explorer  | **$750+**   |
| `Builder - 9% Off`     | Builder   | **$1,500+** |
| `Innovator - 15% Off`  | Innovator | **$2,500+** |

Tier is determined purely by combined PAID spend over the last 365 days (net of refunds) for the whole **household**. Households are built with a union-find over three overlapping signals extracted from each order's `billingPerson`:

- **Address** — normalized `street + city + state + ZIP5`, with street-type and directional abbreviations collapsed (`Street`↔`St`, `Avenue`↔`Ave`, `North`↔`N`, …).
- **Last name + ZIP5** — catches a family who moved street but kept the ZIP, and generally pools "Smith in 22903" together even when one parent types a different unit number than the other.
- **First + last name** — pools a single person's work and personal email, or a maiden/married-name pair, when the typed name matches.

Any two emails that ever share **any** of those signals (on any order) are pooled into one household and their orders combined. Minor typos are merged via `difflib.SequenceMatcher` with intentionally generous thresholds: `≥ 0.88` for addresses, `≥ 0.90` for names. Orders missing all three signals fall back to the email being its own one-member household. The bias throughout is toward **over-pooling rather than under-pooling** — business preference is to grant a tier discount to a legitimate household rather than split it across accounts.

Every member email of a qualifying household is assigned the **same** tier. `NEVER_DOWNGRADE` is applied at the household level — if any member already holds a higher tier than the household's combined spend qualifies for, the whole household is lifted to that higher tier so paired parent accounts stay in sync.

The three groups already exist in Ecwid (ids `28911501`, `28911502`, `28911751`) and are gated by three matching promotions (`4016043`, `4016044`, `4016045`) targeting the eligible camp/event categories.

Historic note: earlier spec had a dual-path (Path A subscription months OR Path B spend) at `$1,950 / $3,750 / $5,550`. Replaced on 2026-12-07 with the simpler single-path 12-month total at `$750 / $1,500 / $2,500`.

## Camp SKU structure (unified schedule, as of 2026-12-08)

Every Camp product — 1-Day and 5-Day — is **one Ecwid product with two required `RADIO` options** on a single clock: `Length` and `Extended Care`. Do not split a date or week into separate SKUs; the single-product-with-options pattern keeps the catalog clean and lets loyalty promotions target one row per date.

### Unified daily hours

| Segment | Clock |
|---|---|
| Before Care           | `8:00 AM – 9:00 AM` |
| AM Half-Day           | `9:00 AM – 12:00 PM` |
| PM Half-Day           | `1:00 PM – 4:00 PM` |
| Full-Day              | `9:00 AM – 4:00 PM` |
| After Care            | `4:00 PM – 5:30 PM` |
| Late pickup fee       | `$1 / minute` after `5:30 PM` (excluded from loyalty) |

### 1-Day Camps (29 products in `175336115 1-Day Camps`) — base `$79.00`

`Length` (required):

| Choice | Modifier | Total |
|---|---|---|
| AM Half-Day (9:00 AM – 12:00 PM) | `$0`  | `$79.00` |
| PM Half-Day (1:00 PM – 4:00 PM)  | `$0`  | `$79.00` |
| Full-Day (9:00 AM – 4:00 PM)     | `+$40` | `$119.00` |

`Extended Care` (required, default `No Extended Care`):

| Choice | Modifier |
|---|---|
| No Extended Care | `$0` |
| Before Care (8:00 AM – 9:00 AM) | `+$15` |
| After Care (4:00 PM – 5:30 PM) | `+$25` |
| Before + After Care Bundle (8–9 AM & 4–5:30 PM — Save $5) | `+$35` |

### 5-Day Camps (structure retained for future Summer Camps) — base `$374.99`

The two Spring Break 5-Day camps that previously used this structure (`878468768` Minecraft Inventors Academy, `878626535` Robot Rumble, April 5–9) were **disabled on 2026-12-08** — no further week-long camps of that type are planned. Keep the following structure spec on file for future Summer Camps, which will live in `Camps` + `Summer Break` (`175336884`) — intentionally NOT in `1-Day Camps` (`175336115`).

`Length` (required):

| Choice | Modifier | Total |
|---|---|---|
| AM Half-Day (9:00 AM – 12:00 PM) | `$0`   | `$374.99` |
| PM Half-Day (1:00 PM – 4:00 PM)  | `$0`   | `$374.99` |
| Full-Day (9:00 AM – 4:00 PM)     | `+$125` | `$499.99` |

`Extended Care` (required, default `No Extended Care`):

| Choice | Modifier |
|---|---|
| No Extended Care | `$0` |
| Before Care — Full Week (8:00 AM – 9:00 AM) | `+$49` |
| After Care — Full Week (4:00 PM – 5:30 PM) | `+$89` |
| Before + After Care Bundle — Full Week (8–9 AM & 4–5:30 PM — Save $19) | `+$119` |

Single-Day Extended Care drop-in rates (standalone — NET RATE, never discounted): `$15` AM / `$25` PM / `$35` AM+PM Bundle.

### Loyalty discount interaction with Extended Care

Because `Extended Care` is a radio modifier **on** the Camp SKU, Ecwid's automatic 3% / 9% / 15% promotion applies to the combined line item — the camp AND the bundled Extended Care get the loyalty % together. This is intentional: it keeps checkout one-click and rewards members who book care alongside camp.

Standalone drop-in Extended Care (if ever added as its own SKU) remains net rate and must live outside the loyalty-targeted categories (use `210072502 Extended Care` for those).

### Known label-rename gotcha

The `Length` and `Extended Care` option text on all 31 Camp products was rewritten via the REST API on 2026-12-08 after first `DELETE`-ing their existing combinations (combinations lock the choice text, returning 409 Conflict on any rename). If you ever restore inventory-tracked variations on these products, re-rename the options **before** rebuilding combinations, or do the rename in **Admin → Catalog → Product → Options & Variations** which handles the combinations update automatically.

The `defaultChoice` field on the two rewritten options did not persist via REST — the storefront visually defaults to the first choice in each list (AM Half-Day for Length, No Extended Care for Extended Care). Set a different default in the admin UI if needed.

## Usage

```bash
npm run loyalty-dry      # DRY_RUN=true   SYNC_LOYALTY=false  — reads only, prints decisions
npm run loyalty-apply    # DRY_RUN=false  SYNC_LOYALTY=false  — recurring run; NEVER_DOWNGRADE honored
npm run loyalty-sync     # DRY_RUN=false  SYNC_LOYALTY=true   — one-time clean migration; allows downgrades + pruning
```

Run from the repo root, the same way `npm run github` runs. The script (`scripts/ecwid-loyalty-tiers/assign-loyalty-tiers.mjs`) loads `ECWID_REST_SECRET` and `ECWID_STORE_ID` from `C:/Code/.env` via `dotenv`, same as the other `scripts/**/*.mjs` entries.

## Safety switches (top of `assign_loyalty_tiers.py`)

| Flag | Default | What it does |
|---|---|---|
| `DRY_RUN`                 | `true`  | Reads everything, prints decisions, mutates nothing. |
| `NEVER_DOWNGRADE`         | `True`  | A customer in a higher tier is left alone during recurring runs. |
| `SYNC_LOYALTY`            | `false` | One-time clean sync: prunes non-qualifiers to `groupId=0` AND overrides `NEVER_DOWNGRADE` so downgrades can happen. |
| `CREATE_MISSING_ACCOUNTS` | `True`  | Past guest-checkout emails that qualify get a new Ecwid customer record and are assigned directly. |
| `PROTECTED_GROUP_IDS`     | `{24921001, 25189501}` | `Owner` and `Free` are never touched. |

## Optional external spend (QuickBooks birthday-party invoices)

If `external_spend.csv` exists next to the script (columns: `email,amount,date`), those rows are folded into **the household that owns the email**: the email is looked up in the union-find map from step 2, and the amount is added to that household's total. Emails that have no Ecwid order history become their own one-member household so the external spend still counts. Any date format Python can parse works; dates older than 365 days are ignored. Override the path with `EXTERNAL_SPEND_CSV=/path/to/file.csv`.

This lets Birthday Party QuickBooks invoices (which don't flow through Ecwid checkout) still count toward the household's 12-month total.

## Loyalty promotion targeting

The three promotions (`4016043 / 4016044 / 4016045`) currently target 13 camp/event categories:

```
175336881  Camps (parent)         175336884  Summer Break
175336115  1-Day Camps            186014508  CHS Day School
175336882  Winter Break           182132326  Albemarle County Public Schools
175628338  Spring Break           182125822  Charlottesville City Public Schools
175336875  Gaming Fridays         182129829  Peabody School
187847609  WRO                    182129830  Covenant School
207317515  Upcoming
```

Excluded by design: `210051576 Memberships`, `174945554 Gift Card`, Classes/Coding/Robotics/Math/Homeschool (classes & tutoring are net-rate), Drop-In Robotics. Two disabled categories exist as destinations for future excluded SKUs: `210072501 Camp Packs`, `210072502 Extended Care`.

Ecwid promotions have no exclusion field — if future 3-Week/6-Week Camp Packs or Extended Care products end up in `Camps / 1-Day Camps / Summer Break / Winter Break / Spring Break`, they will incorrectly receive the loyalty discount. Put those products in the dedicated `Camp Packs` or `Extended Care` categories instead.

## Report

At the end the script prints counts by action:

```
REPORT
  already_correct: N          (per-member: already in the correct group)
  created: N                  (guest-checkout emails → new customer + group)
  household_below_threshold: N
  households_assigned: N      (households that earned a tier)
  households_multi_email: N   (households with more than one member email)
  preserved_higher: N         (NEVER_DOWNGRADE kept a higher tier; 0 when SYNC_LOYALTY=true)
  protected: N                (in Owner/Free; left alone)
  pruned: N                   (SYNC_LOYALTY only: removed from loyalty group → General)
  updated: N                  (existing customer moved to a new group)

  Final per-tier count:
    Explorer - 3% Off:    N
    Builder - 9% Off:     N
    Innovator - 15% Off:  N
```

Step [2/4] additionally prints fuzzy-merge counts per signal type (`addr:` / `lastzip:` / `fullname:`) so you can spot runs where one signal is doing all the pooling work.

## Last apply (2026-12-08)

At `$750 / $1,500 / $2,500` thresholds, after `SYNC_LOYALTY=true` migration:

- `Explorer - 3% Off`: **60** customers
- `Builder - 9% Off`: **23** customers
- `Innovator - 15% Off`: **8** customers
- Pruned: 90 (previously-qualifying at old $500/$1,250/$2,500 thresholds)
- Downgraded: 10 (Builder → Explorer)
