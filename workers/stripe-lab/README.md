# Stripe STEM Lab staging guide

See [the staff guide](STAFF.md) for inventory and staffing. Production uses production.mjs, wrangler.toml and a dedicated D1 database. The January schedule and inventory migration have already been applied. The instructions below cover staging only.
Use a separate Stripe test account/mode, Ecwid test store and Cloudflare D1 database for staging.
Never switch modes on the same database. Keep the legacy Ecwid group and its unlimited promotion out of Stripe enrollments.

## Staging

1. Run node test.mjs with Node 22.13+ from this directory. Tests use a mock network and in-memory SQLite.
2. Provision a D1 binding named DB and apply schema.sql, ledger.sql, lifecycle.sql and (only on staging) staging-schema.sql. Configure SITE as the exact site origin without a trailing slash. Set ECWID_STORE_ID to the staging store. In Cloudflare secrets configure STRIPE_KEY (test mode), ECWID_TOKEN (read_orders, read_catalog and for production read_customers) and DISCOUNT_PATH (a random confidential path component, at least 32 characters). Keep private endpoints out of logs. No keys go in Hugo.
3. Use catalog.mjs for spring 2027. Each option must match its product, option label, exact date text and price in cents. Duration covers the entire selected series. The earlier classes.mjs, class_sessions and discount.mjs are no longer used for pricing. Keep fall-only listings out of the allowlist. Check staging_checks for price mismatches before opening the callback.
4. Staging polls the pinned Stripe test subscription every five minutes. Set the verified email and customer ID privately in staging_owner and leave until_ts at zero outside an approved test. The temporary callback is removed. For a new authorized test, set a short future deadline and register /discount/<DISCOUNT_PATH> with Ecwid only during that window. Restore the previous URL and reset the deadline after testing.
5. The discount contains a LAB reference. The Worker searches orders for each household with a hold, accepts only a paid matching custom discount and records the order ID exactly once. The receipt trigger spends the existing hold. No child names, ages or notes are stored. Check lab_reservations, claims and lab_receipts together. Held and spent hours both reduce availability. A cart needs enough hours on one invoice for every eligible line. Repeated selections reuse the hold. Duplicate registrations for the identical selection on the same invoice require review.
6. The ten-minute job checks Stripe metadata, paid invoice, captured payment and exact Ecwid customer. It uses subscription periods, not calendar months. Review failures, duplicate emails and stale sync alerts. Credits go stale after 20 minutes. Check Cloudflare request limits before scaling as the scan includes unrelated subscriptions and charge lookups. The cron must be monitored especially in May. For tagged subscriptions ending a billing period in June the job sets cancel_at_period_end. Verify this in Stripe before June. No opt-in is inferred and there is no automatic restart. The checkout calendar uses UTC. Check month-boundary behavior before launch.
7. Each successful quote refreshes the hold. After 24 hours without a quote, two complete order scans at least ten minutes apart must find no order before the hold is released. Pending orders stay reserved. Rebooking receives a new reference. A late matched payment counts against the original invoice and is flagged for review. Keep the claims and event history intact.
8. Before production, verify all four plan prices against pricing.toml, Stripe test-clock renewals, voids, refunds, abandoned carts, valid and expired discounts, two-cart concurrency, sibling accounts, the May cutoff and September re-enrollment. Keep the old store subscriptions separate. Review existing subscribers individually to prevent double charges.
9. Loyalty remains a separate process. Preserve the earned tier through summer after a qualifying May payment. Count summer months toward the streak only after confirmed September return or approved extension. Do not count a survey response as a payment. Check original terms before changing existing subscribers. No automatic loyalty writes or email delivery are included.

## Draft fall invitation

Would you like to come back to STEM Lab this fall? Reply yes, no or unsure and tell us which classes interest you. Your reply helps us plan and will never start a charge. To return, sign up again in September or by your agreed return date.
Test mode requires PRICE_OPEN_WORKSHOP, PRICE_CORE_ROBOTICS, PRICE_PLUS_ROBOTICS and PRICE_HOMESCHOOL from the Stripe sandbox. Live mode uses the verified catalog IDs in index.mjs. Keep the sandbox and live resources separate. Automatic tax is disabled for these memberships.

## Class credit adjustments

The Worker reads Ecwid orders. It never issues cash refunds, cancels registrations or changes loyalty tiers. Confirmed full refunds of class-only orders and confirmed cancellations restore hours on the original active invoice. No credit carries into the next period. A partial refund, mixed refund, delivered order, conflicting evidence or late payment requires review. Ecwid carts can be restored after inactivity, so check late payments for overuse. An API failure leaves the hold unchanged.

Review exceptions with this read-only query. Resolve against the Ecwid order before changing any hours.

    SELECT a.ref,a.review,p.order_id,h.state,h.minutes FROM lab_activity a JOIN claims h ON h.cart=a.ref LEFT JOIN lab_receipts p ON p.ref=a.ref WHERE a.review IS NOT NULL;
