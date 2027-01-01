---
title: "Member Account | Blue Ridge Boost"
page_title: "Member Account"
page_subtitle: "Sign in to see your loyalty tier and manage your orders"
description: "Sign in to your Blue Ridge Boost account to apply your Loyalty tier at checkout, view past orders, and manage your household details."
draft: false
layout: single
section: "account"
robots: "noindex, follow"
sitemap_exclude: true
---

<div class="account-page">

<section class="account-intro">
  <p>
    Signed in with the email tied to your household? Your Loyalty tier (up to
    {{< price path="loyalty.hard_cap_percent" plain="true" suffix="%" >}} off eligible camps, Gaming Fridays, and birthday parties)
    applies automatically at checkout.
    <a href="/loyalty/">See how tiers work →</a>
  </p>
</section>

<p class="account-lab">STEM Lab families can <a href="/stem-lab/#pricing">compare plans</a>, <a href="/classes/#classes-list">choose classes</a> or <a href="/stem-lab/#reserve">request Open Lab time</a>. Use the same email for your store account and Stripe membership.</p>

<div id="brb-account-storefront">
  <script data-cfasync="false" type="text/javascript" src="https://app.ecwid.com/script.js?106136041&data_platform=code" charset="utf-8"></script>
  <script type="text/javascript">
    xProductBrowser(
      "views=grid(20,5) list(60) table(60)",
      "categoryView=grid",
      "id=my-store-106136041"
    );
  </script>
</div>

</div>

<style>
.account-page {
  max-width: 900px;
  margin: 1rem auto 3rem;
  padding: 0 1rem;
}

.account-intro {
  margin: 0 0 1.5rem;
  padding: 1rem 1.25rem;
  background: #f5f8fc;
  border-left: 3px solid #0866E8;
  border-radius: 8px;
}

.account-intro p {
  margin: 0;
  color: #0f1b2d;
  font-size: 0.95rem;
  line-height: 1.55;
}

.account-intro a {
  color: #0866E8;
  font-weight: 600;
}
main:has(.account-page .ec-cart) .page-header,
.account-page:has(.ec-cart) > :is(.account-lab,.account-intro) { display:none }
.account-page:has(.ec-cart) {margin-top:0;padding:0;max-width:1020px}
.account-page .ec-cart .brb-booking {
  display:block;box-sizing:border-box;color:#132849;text-align:left;
  font:16px/1.45 Arial,sans-serif;margin:0 0 12px;
}
.account-page .ec-cart .brb-booking h2 {
  display:block;font:bold 22px/1.25 Arial,sans-serif;margin:0 0 6px;color:#132849;
}
.account-page .ec-cart .brb-booking p {
  display:block;margin:0 0 3px;font:15px/1.45 Arial,sans-serif;color:#465b78;
}
.account-page .ec-cart .brb-booking div {
  display:flex!important;gap:10px;justify-content:space-between;align-items:baseline;
  color:#364f6f;font:16px/1.4 Arial,sans-serif;margin-top:9px;
}
.account-page .ec-cart .brb-booking b {
  font:bold 16px/1.35 Arial,sans-serif;text-align:right;color:#132849;
}
.account-page .ec-cart .brb-booking .brb-tuition {border-top:1px solid #cddbed;padding-top:14px;margin-top:16px}
.account-page .ec-cart .brb-booking button {
  display:block;cursor:pointer;text-decoration:underline;color:#174fae;border:0;background:transparent;
  font:bold 15px/1.4 Arial,sans-serif;padding:12px 0 6px;margin-top:4px;
}
.account-page .ec-cart .brb-booking button:focus-visible {outline:2px solid #174fae}
.account-page .brb-booking:not(.brb-expanded) ~ .ec-cart__products,
.account-page .brb-booking:not(.brb-expanded) ~ .ec-cart__summary :is(.ec-cart-summary__row--items,.ec-cart-summary__row--discount) {
  display:none!important;
}
.account-page .brb-booking.brb-expanded > :is(div,p,h2) {display:none!important}
</style>
