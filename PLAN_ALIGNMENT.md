# Plan Alignment — Repo Audit for Master Operations & Pricing Rollout

Snapshot of what controls what in this repo, where values are hardcoded today, and where the new Single Source of Truth (SSOT) should land before any layout work.

## Stack at a glance

- **Hugo** static site (`hugo-extended` v0.161) with the custom `bigspring-hugo` theme vendored under `src/themes/bigspring-hugo/`. Site-level overrides live under `src/layouts/` and take precedence over the theme.
- **Content** in `src/content/english/` (single locale). Hugo config in `src/config/_default/` (`hugo.toml`, `params.toml`, `menus.en.toml`, `languages.toml`, `module.toml`) with env overlays in `src/config/production/` and `src/config/development/`.
- **Styling:** SCSS under `src/assets/scss/`, compiled via Hugo pipelines. `postcss.config.cjs` applies PurgeCSS in production (keyed off `hugo_stats.json`).
- **Build output:** `hugo … --destination ./docs` writes into `src/docs/`. The `copy` npm script syncs `src/docs/*` → repo-root `/docs/` (which GitHub Pages serves). Do NOT hand-edit `src/docs/` — it's generated.
- **Checkout:** Ecwid. Store id is referenced via `site.Params.ecwid_store_id` (see `src/layouts/partials/header.html:135`) and hardcoded `106136041` in page-embedded scripts. Ecwid cart widget lives in header actions (`header.html:70`). Ecwid REST scripts under `scripts/` use credentials from `C:/Code/.env` (outside the repo).
- **Analytics / consent:** GTM in `src/layouts/partials/head.html:116`, Consent Mode defaults ("granted") in `src/layouts/partials/consent-defaults.html`, Cookiebot partial exists in `src/layouts/partials/cookiebot.html` (currently **never included** by any layout).

## Routes / content map

Pages live in `src/content/english/*.md` (or `/<section>/_index.md`). Layout selection falls back to `src/layouts/_default/single.html` or `list.html` unless the front-matter sets `layout:` or the content sits in a section with a dedicated template.

| URL | Content file | Layout |
|---|---|---|
| `/` | `_index.md` | `layouts/index.html` |
| `/math/` | `math/_index.md` | `_default/list.html` |
| `/classes/<age>/` | `classes/*.md` | `layouts/classes/single.html` |
| `/camps/` | `camps.md` | `_default/camps-hub.html` (via front-matter) |
| `/1-day-camps/` | `1-day-camps.md` | `_default/camp-page.html` |
| `/winter-break-camps/` | `winter-break-camps.md` | `_default/camp-page.html` |
| `/spring-break-camps/` | `spring-break-camps.md` | `_default/camp-page.html` |
| `/summer-camps/` | `summer-camps/_index.md` | `_default/camp-page.html` |
| `/advanced-stem-camps/` | `advanced-stem-camps.md` | `_default/single.html` |
| `/quest-for-excellence-camps/` | `quest-for-excellence-camps.md` | single |
| `/bootcamps/` | `bootcamps.md` | single |
| `/fire-sale/` | `fire-sale.md` | single |
| `/gaming/` | `gaming.md` | `_default/gaming.html` |
| `/birthdays/` | `birthdays.md` | single |
| `/tutoring/` | `tutoring.md` | single |
| `/sat-act-prep/` | `sat-act-prep.md` | single |
| `/test-prep/` | `test-prep/_index.md` | list |
| `/robotics-lab/` | `robotics-lab.md` | single |
| `/computer-lab/` | `computer-lab.md` | single |
| `/wro/` | `wro.md` | single |
| `/open-house/` | `open-house.md` | single |
| `/contact/` | `contact.md` | `_default/contact.html` |
| `/scholarships/` | `scholarships.md` | `_default/scholarships.html` |
| `/faq/` | `faq.md` | single |
| `/vision/` | `vision.md` | single |
| `/instructors/` | `instructors/` | `layouts/instructors/` |
| `/terms/` | `terms.md` | single |
| `/privacy-policy/` | `privacy-policy.md` | single |
| `/payment-policy/` | `payment-policy.md` | single |
| `/refund-policy/` | `refund-policy.md` | single — **also embeds the Cookiebot declaration** |
| `/payment-error/` | `payment-error.md` | single |
| `/blog/` | `blog/_index.md` | list |

## Navigation

- Primary menu: `src/config/_default/menus.en.toml` (parents: Math, Camps, Parties, Tutoring, Robotics, Computer Lab).
- Rendered by `src/layouts/partials/header.html` (desktop nav + mobile drawer).
- Footer menus pull `site.Menus.footer` (none currently defined) plus hardcoded Policies/Connect columns in `src/layouts/partials/footer.html`.

## Promo strip / banners

- **Site-wide promo strip** rendered by `src/layouts/partials/topbar.html:19` from `site.Params.promo_text` + `site.Params.promo_expires`. Current values set in `src/config/_default/params.toml:47-48` → "Black Friday Sale: 20% off everything · Ends Nov 30, 2026". **Expired — clear.**
- **Per-page `.promo-callout` blocks** (expired Thanksgiving / Nov 30 / 20% off):
  - `src/layouts/_default/camp-page.html:15-21` (affects 1-Day, Winter, Spring, Summer camp pages)
  - `src/content/english/birthdays.md:96-100`
  - `src/content/english/camps.md:51-55`
  - `src/content/english/robotics-lab.md:60-69` (already HTML-commented but worth removing)
- Styling: `src/assets/scss/_common.scss:5` `.promo-callout` block — comment is stale ("Shared Thanksgiving-savings callout").

## Ecwid embeds

Pages that embed the Ecwid product browser inline (hardcoded store id `106136041`, different `defaultCategoryId` per page):

- `1-day-camps.md`, `summer-camps/_index.md`, `winter-break-camps.md`, `spring-break-camps.md`, `quest-for-excellence-camps.md`, `advanced-stem-camps.md`, `gaming.md`, `bootcamps.md`, `fire-sale.md`, `sat-act-prep.md`, `test-page.md`, `open-house.md`, `math/_index.md`, `classes/*.md`, `computer-lab.md`, `robotics-lab.md`.
- Header cart widget: `src/layouts/partials/header.html:70` (`<div class="ec-cart-widget">`) — plus deferred `app.ecwid.com/script.js` loader at `header.html:124-148`.
- REST product-maintenance scripts under `scripts/one-day-camps/`, `scripts/summer-camps/`, `scripts/gaming/` — wired to npm scripts in `package.json`. Secrets come from `C:/Code/.env`.

## Cookiebot / "not authorized" error

- `src/content/english/refund-policy.md:100` embeds `<script id="CookieDeclaration" src="…/30dbd489-…/cd.js">`. When the CBID's domain whitelist in the Cookiebot dashboard doesn't include `blueridgeboost.com`, the injected `<div id="CookieDeclarationUserStatus…">` renders the literal text **"BLUERIDGEBOOST.COM is not authorized …"** at the bottom of the page.
- `src/layouts/partials/cookiebot.html` defines the Cookiebot *banner* loader but is **not referenced by any layout** (no `partial "cookiebot.html"` anywhere). It also contains malformed markup: line 11 ("Optional: auto-close banner but keep privacy button") is raw text outside any comment / script tag — would render as body text if ever included.
- Recommended: strip the `CookieDeclaration` from `refund-policy.md` (either remove or replace with a plain "Contact us to see what cookies we use" note), and leave the unused `cookiebot.html` partial alone (or fix its comment delimiters if we plan to wire it up).

## Hardcoded values to migrate to SSOT

Locations found during audit (source files only; ignoring regenerable `src/docs/`):

### Prices
- `advanced-stem-camps.md:109,113` — `$599.99`, `$399.99`
- `birthdays.md:86,133,139,170,186,193` — `$99.99`, `$15`, `$599.99`, `$25`, `+$10/+$15/+$18/+$25`
- `computer-lab.md:35,40,72,95,111` — `$99/mo`, `$149/mo`, `$15/hr`, `$75/hr`, `$15` member row
- `robotics-lab.md:39,44,76,103,119,162` — same pattern as computer-lab
- `summer-camps/_index.md:56,57` — `$599.99`, `$399.99`
- `tutoring.md:83,94,105` — `$75/hr`, `$85/hr`, `$95/hr`
- `test-prep/_index.md:94` — `$125`
- `fire-sale.md:5,13,32` — `$75 off`, `$250 off`
- `payment-policy.md:62,69` — `$25` NSF / late fee
- `terms.md:77` — `$25` NSF fee

### Camp hours (`8:30 AM – 5:00 PM`)
- `summer-camps/_index.md:53`
- `spring-break-camps.md:53`

### Expired promo strings
- `params.toml:47-48` (site-wide strip)
- `camp-page.html:15-21` (every camp page using this layout)
- `birthdays.md:97`, `camps.md:52`, `robotics-lab.md:60-69` (commented but present)
- `_common.scss:5` (stale comment only)

## Where the SSOT will live

Hugo reads any `src/data/*.toml|yaml|json` automatically into `site.Data.<basename>`, accessible in every template (`{{ site.Data.pricing.subscriptions.core.monthly }}`) and in markdown via partial calls. Chosen format: **TOML** (consistent with the rest of `src/config/`).

New file: `src/data/pricing.toml` — contains Monthly Subscriptions, Trial Class hook, Summer Camps (base + package deals + loyalty tiers), Extended Care, Gaming Fridays, and the 3-tier Dual-Path Loyalty Model. All values from the Master Operations spec. Loyalty-eligibility is marked on each SKU so pricing templates can enforce "zero stacking" at render time.

Pages are NOT being rewritten yet (per "do not modify page layouts"). Phase-2 refactors will replace each hardcoded `$…` with a `{{ with site.Data.pricing.* }}…{{ end }}` or a shortcode (`{{< price "summer.full_day.base" >}}`).

## Immediate cleanup (this change set)

- [x] Delete the site-wide expired promo in `params.toml` (clear `promo_text` / `promo_expires`; the topbar partial already no-ops when `promo_text` is empty).
- [x] Delete the `.promo-callout` block in `src/layouts/_default/camp-page.html`.
- [x] Delete the `.promo-callout` blocks in `birthdays.md` and `camps.md`.
- [x] Remove the already-commented promo block in `robotics-lab.md`.
- [x] Remove the broken `CookieDeclaration` embed from `refund-policy.md` (page no longer prints the "not authorized" error).
- [x] Add `src/data/pricing.toml` as the SSOT for all new prices and operational rules.
- [x] Verify `hugo build` still compiles cleanly.

## Out of scope (next phase)

- Replacing each hardcoded `$…` value on pages with lookups into `site.Data.pricing`.
- Deciding a Loyalty-eligibility badge pattern for the Ecwid product pages (Ecwid still carries its own price strings — our site strings must stay in sync via `scripts/`).
- Reviewing the site-wide `.promo-callout` CSS in `_common.scss` once we know whether future promos will reuse it.
- Deciding whether to wire up `cookiebot.html` properly or remove it entirely.
