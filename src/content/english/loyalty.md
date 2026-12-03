---
title: "Loyalty Program | Blue Ridge Boost"
page_title: "Blue Ridge Boost Loyalty Program"
description: "Our 3-tier dual-path loyalty program rewards Blue Ridge Boost households with up to 15% off eligible camps, classes, and events."
draft: false
layout: single
section: "loyalty"
keywords:
  - Blue Ridge Boost loyalty
  - STEM camp discount Charlottesville
  - loyalty program kids camps
robots: "index, follow"
---

<div class="loyalty-page">

<section class="loyalty-intro">
<p class="loyalty-lede">Three tiers. Two ways to qualify. One simple rule: whichever path puts you higher is the one you get. Loyalty is capped at {{< price path="loyalty.hard_cap_percent" plain="true" suffix="%" >}} off and never stacks with other discounts.</p>
</section>

<section class="loyalty-tiers">
<h2>The Three Tiers</h2>
<div class="loyalty-tier-grid">

<article class="loyalty-tier loyalty-tier--1">
<h3 class="loyalty-tier__name">{{< price path="loyalty.tier1.label" plain="true" >}}</h3>
<p class="loyalty-tier__percent">{{< price path="loyalty.tier1.percent" plain="true" suffix="% off" >}}</p>
<ul class="loyalty-tier__paths">
<li><strong>Path A:</strong> {{< price path="loyalty.tier1.path_a_months" plain="true" >}} consecutive active subscription months</li>
<li><strong>Path B:</strong> {{< price path="loyalty.tier1.path_b_spend_min" >}}+ in rolling 12-month camp &amp; event spend</li>
</ul>
</article>

<article class="loyalty-tier loyalty-tier--2">
<h3 class="loyalty-tier__name">{{< price path="loyalty.tier2.label" plain="true" >}}</h3>
<p class="loyalty-tier__percent">{{< price path="loyalty.tier2.percent" plain="true" suffix="% off" >}}</p>
<ul class="loyalty-tier__paths">
<li><strong>Path A:</strong> {{< price path="loyalty.tier2.path_a_months" plain="true" >}} consecutive active subscription months</li>
<li><strong>Path B:</strong> {{< price path="loyalty.tier2.path_b_spend_min" >}}+ in rolling 12-month camp &amp; event spend</li>
</ul>
</article>

<article class="loyalty-tier loyalty-tier--3">
<h3 class="loyalty-tier__name">{{< price path="loyalty.tier3.label" plain="true" >}}</h3>
<p class="loyalty-tier__percent">{{< price path="loyalty.tier3.percent" plain="true" suffix="% off" >}}</p>
<ul class="loyalty-tier__paths">
<li><strong>Path A:</strong> {{< price path="loyalty.tier3.path_a_months" plain="true" >}} consecutive active subscription months</li>
<li><strong>Path B:</strong> {{< price path="loyalty.tier3.path_b_spend_min" >}}+ in rolling 12-month camp &amp; event spend</li>
</ul>
</article>

</div>
</section>

<section class="loyalty-rules">
<h2>How It Works</h2>
<ul>
<li><strong>Two paths, best result wins.</strong> Your household qualifies by Path A (subscription months) OR Path B (rolling spend), whichever puts you in the higher tier.</li>
<li><strong>No stacking.</strong> The tier discount applies to a single eligible item at checkout. It does not combine with multi-week camp packages, extended care, or monthly subscriptions.</li>
<li><strong>Hard cap at {{< price path="loyalty.hard_cap_percent" plain="true" suffix="%" >}}.</strong> No promo code combination exceeds this.</li>
<li><strong>Automatic at checkout.</strong> Sign in to your Blue Ridge Boost account before you book — we'll apply the right tier.</li>
</ul>
</section>

<section class="loyalty-faq">
<h2>What Counts Toward Each Path?</h2>
<p><strong>Path A (subscription months):</strong> Each active month of any Monthly Subscription (Maker Lab, Core Robotics, Plus Robotics) counts as one month. June–August summer pauses still count toward consecutive months.</p>
<p><strong>Path B (12-month spend):</strong> Camp registrations (summer and break camps), gaming events, and one-off workshops all count. Multi-week camp packages count toward Path B even though they don't stack with the Loyalty %.</p>
</section>

<section class="loyalty-cta">
<p>Questions about your tier? <a href="mailto:office@blueridgeboost.com?subject=Loyalty%20Tier%20Question">Email us</a> and we'll pull up your household history.</p>
</section>

</div>

<style>
.loyalty-page {
  --loy-navy: #0b2545;
  --loy-blue: #0866E8;
  --loy-text: #0f1b2d;
  --loy-muted: #52657a;
  --loy-border: #d9e1ec;
  --loy-soft: #f5f8fc;
  --loy-bg: #ffffff;
  max-width: 1000px;
  margin: 1rem auto 3rem;
  padding: 0 1rem;
  color: var(--loy-text);
}

.loyalty-intro {
  margin: 0 0 2rem;
}

.loyalty-lede {
  margin: 0;
  color: var(--loy-text);
  font-size: 1.1rem;
  line-height: 1.6;
}

.loyalty-tiers h2,
.loyalty-rules h2,
.loyalty-faq h2 {
  margin: 0 0 1rem;
  color: var(--loy-navy);
  font-size: 1.4rem;
  font-weight: 800;
}

.loyalty-tier-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
  margin: 0 0 2.5rem;
}

.loyalty-tier {
  padding: 1.4rem 1.25rem;
  background: var(--loy-bg);
  border: 1px solid var(--loy-border);
  border-radius: 14px;
  box-shadow: 0 4px 14px rgba(11, 31, 63, 0.06);
}

.loyalty-tier--1 { border-top: 4px solid #6b8ab8; }
.loyalty-tier--2 { border-top: 4px solid #0866E8; }
.loyalty-tier--3 { border-top: 4px solid #0b2545; }

.loyalty-tier__name {
  margin: 0 0 0.25rem;
  color: var(--loy-navy);
  font-size: 1.15rem;
  font-weight: 800;
}

.loyalty-tier__percent {
  margin: 0 0 0.9rem;
  color: var(--loy-blue);
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1.1;
}

.loyalty-tier__paths {
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--loy-border);
}

.loyalty-tier__paths li {
  padding: 0.6rem 0;
  border-bottom: 1px solid var(--loy-border);
  font-size: 0.88rem;
  line-height: 1.5;
}

.loyalty-tier__paths li:last-child {
  border-bottom: none;
}

.loyalty-tier__paths strong {
  color: var(--loy-navy);
  font-weight: 700;
}

.loyalty-rules,
.loyalty-faq {
  margin: 0 0 2rem;
}

.loyalty-rules ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.loyalty-rules li {
  padding: 0.6rem 0;
  border-bottom: 1px solid var(--loy-border);
  font-size: 0.95rem;
  line-height: 1.55;
}

.loyalty-rules li:last-child {
  border-bottom: none;
}

.loyalty-rules strong,
.loyalty-faq strong {
  color: var(--loy-navy);
}

.loyalty-faq p {
  margin: 0 0 0.9rem;
  color: var(--loy-text);
  font-size: 0.95rem;
  line-height: 1.6;
}

.loyalty-cta {
  padding: 1rem 1.25rem;
  background: var(--loy-soft);
  border: 1px solid var(--loy-border);
  border-radius: 10px;
  text-align: center;
}

.loyalty-cta p {
  margin: 0;
  color: var(--loy-text);
  font-size: 0.95rem;
}

.loyalty-cta a {
  color: var(--loy-blue);
  font-weight: 600;
}

@media (max-width: 760px) {
  .loyalty-tier-grid {
    grid-template-columns: 1fr;
  }
}
</style>
