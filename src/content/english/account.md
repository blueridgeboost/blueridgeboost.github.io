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

<p>STEM Lab families can <a href="/stem-lab/#pricing">compare plans</a>, <a href="/classes/#classes-list">choose classes</a> or <a href="/stem-lab/#reserve">request Open Lab time</a>. Use the same email for your store account and Stripe membership.</p>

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
</style>
