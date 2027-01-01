---
title: "Loyalty & Rewards | Blue Ridge Boost"
page_title: "Blue Ridge Boost Loyalty & Rewards"
description: "Earn up to 15% off camps, Gaming Fridays, and birthday parties. Two paths (consecutive subscription months OR rolling 12-month spend) and household pooling across siblings."
draft: false
layout: single
section: "loyalty"
keywords:
  - Blue Ridge Boost loyalty
  - STEM camp discount Charlottesville
  - family loyalty program
  - household rewards kids camps
robots: "index, follow"
---

<div class="loyalty-page">

<section class="loyalty-hero">
  <p class="loyalty-hero__eyebrow">Loyalty Rewards</p>
  <h2 class="loyalty-hero__headline">Unlock up to {{< price path="loyalty.hard_cap_percent" plain="true" suffix="% Off" >}} Camps, Parties, and Gaming Fridays</h2>
  <p class="loyalty-hero__sub">Discounts applied automatically at checkout.</p>
  <div class="loyalty-hero__pooling">
    <span class="loyalty-hero__pooling-badge">Household Pooling</span>
    <p>All children at the same primary address pool under <strong>one parent login</strong>. Subscriptions and spending count across the household.</p>
  </div>
</section>

<section class="loyalty-tiers">
<h2>Award Tiers</h2>
<div class="loyalty-tier-grid">

<article class="loyalty-tier loyalty-tier--1">
<h3 class="loyalty-tier__name">Tier 1 · {{< price path="loyalty.tier1.label" plain="true" >}}</h3>
<p class="loyalty-tier__percent">{{< price path="loyalty.tier1.percent" plain="true" suffix="% Off" >}}</p>

{{< price path="loyalty.tier1.path_a_months" plain="true" >}} consecutive active subscription months or
{{< price path="loyalty.tier1.path_b_spend_min" >}}+ rolling 12-month camp/event spend <small>({{< price path="loyalty.tier1.path_b_equiv" plain="true" >}})</small>
</article>

<article class="loyalty-tier loyalty-tier--2">
<h3 class="loyalty-tier__name">Tier 2 · {{< price path="loyalty.tier2.label" plain="true" >}}</h3>
<p class="loyalty-tier__percent">{{< price path="loyalty.tier2.percent" plain="true" suffix="% Off" >}}</p>
{{< price path="loyalty.tier2.path_a_months" plain="true" >}} consecutive active subscription months or {{< price path="loyalty.tier2.path_b_spend_min" >}}+ rolling 12-month camp/event spend <small>({{< price path="loyalty.tier2.path_b_equiv" plain="true" >}})</small>
</article>

<article class="loyalty-tier loyalty-tier--3">
<h3 class="loyalty-tier__name">Tier 3 · {{< price path="loyalty.tier3.label" plain="true" >}}</h3>
<p class="loyalty-tier__percent">{{< price path="loyalty.tier3.percent" plain="true" suffix="% Off" >}}</p>
{{< price path="loyalty.tier3.path_a_months" plain="true" >}} consecutive active subscription months or {{< price path="loyalty.tier3.path_b_spend_min" >}}+ rolling 12-month camp/event spend <small>({{< price path="loyalty.tier3.path_b_equiv" plain="true" >}})</small>
</article>

</div>

<h3>Discount applies to:</h3>
<ul>
<li>Full-day and half-day weeks at Spring Break and Summer Camps</li>
<li>School-Break One-Day Camps</li>
<li>Camp extended care outside of spring break and summer</li>
<li>In-Center Weekend Birthday Party (base packages only)</li>
<li>Gaming Fridays</li>
</ul>

For <a href="/summer-camps/">summer camps</a>, we automatically apply the better of your loyalty and multi-week rates to tuition. Half-day and full-day weeks count separately. We charge the regular rate for extended care during spring break and summer.

Discounts do not apply to monthly subscriptions, tutoring, mobile parties, birthday party add-ons, competition fees, merchandise, and gift cards.

</section>

<section class="loyalty-savings" id="savings" aria-labelledby="savings-heading">
  <h2 id="savings-heading">Example Savings</h2>

  <div class="loyalty-savings__card">
    <div class="loyalty-savings__scroll">
      <table class="loyalty-savings__table">
        <thead>
          <tr>
            <th scope="col" class="col-item"></th>
            <th scope="col">Standard</th>
            <th scope="col">Explorer</th> <!--<small>3% Off</small></th>-->
            <th scope="col">Builder</th> <!-- <small>9% Off</small></th>-->
            <th scope="col" class="col-hi">Innovator</th><!--<small>15% Off</small></th>-->
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row"><span class="item-name">Full-Day Camp</span><span class="item-meta">Spring break or summer · Weekly</span></th>
            <td class="savings-price">{{< price "summer_camps.full_day.weekly_base" >}}</td>
            <td><span class="savings-price">{{< camp-rate "full_day" "tier1" >}}</span><span class="savings-badge">Save {{< camp-rate "full_day" "tier1" "savings" >}}</span></td>
            <td><span class="savings-price">{{< camp-rate "full_day" "tier2" >}}</span><span class="savings-badge">Save {{< camp-rate "full_day" "tier2" "savings" >}}</span></td>
            <td class="col-hi"><span class="savings-price">{{< camp-rate "full_day" "tier3" >}}</span><span class="savings-badge savings-badge--hi">Save {{< camp-rate "full_day" "tier3" "savings" >}}</span></td>
          </tr>
          <tr>
            <th scope="row"><span class="item-name">Half-Day Camp</span><span class="item-meta">Spring break or summer · Weekly</span></th>
            <td class="savings-price">{{< price "summer_camps.half_day.weekly_base" >}}</td>
            <td><span class="savings-price">{{< camp-rate "half_day" "tier1" >}}</span><span class="savings-badge">Save {{< camp-rate "half_day" "tier1" "savings" >}}</span></td>
            <td><span class="savings-price">{{< camp-rate "half_day" "tier2" >}}</span><span class="savings-badge">Save {{< camp-rate "half_day" "tier2" "savings" >}}</span></td>
            <td class="col-hi"><span class="savings-price">{{< camp-rate "half_day" "tier3" >}}</span><span class="savings-badge savings-badge--hi">Save {{< camp-rate "half_day" "tier3" "savings" >}}</span></td>
          </tr>
          <tr>
            <th scope="row"><span class="item-name">Day Camp</span></th>
            <td class="savings-price">$119.00</td>
            <td><span class="savings-price">$115.43</span><span class="savings-badge">Save $3.57</span></td>
            <td><span class="savings-price">$108.29</span><span class="savings-badge">Save $10.71</span></td>
            <td class="col-hi"><span class="savings-price">$101.15</span><span class="savings-badge savings-badge--hi">Save $17.85</span></td>
          </tr>
          <!--
          <tr>
            <th scope="row"><span class="item-name">1-Day Camp · Half-Day</span><span class="item-meta">Winter / Spring / Teacher-workday · AM session</span></th>
            <td class="is-standard">$79.00</td>
            <td><span class="savings-price">$76.63</span><span class="savings-badge">Save $2.37</span></td>
            <td><span class="savings-price">$71.89</span><span class="savings-badge">Save $7.11</span></td>
            <td class="col-hi"><span class="savings-price">$67.15</span><span class="savings-badge savings-badge--hi">Save $11.85</span></td>
          </tr>
          -->
          <tr>
            <th scope="row"><span class="item-name">Gaming Friday</span></th>
            <td class="savings-price">$45.00</td>
            <td><span class="savings-price">$43.65</span><span class="savings-badge">Save $1.35</span></td>
            <td><span class="savings-price">$40.95</span><span class="savings-badge">Save $4.05</span></td>
            <td class="col-hi"><span class="savings-price">$38.25</span><span class="savings-badge savings-badge--hi">Save $6.75</span></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="loyalty-savings__fine">Illustrative examples. Discounts are applied at check out, see terms for details.</p>
  </div>
</section>

<section class="loyalty-perks">
<h2>Summers</h2>
<div class="loyalty-perks__grid">

<article class="loyalty-perk loyalty-perk--pause">
<h3>Summer Pause</h3>
<p>Stay active through May and keep your discount even if you are inactive over the summer. Return in September to continue your streak.</p>
</article>

<article class="loyalty-perk loyalty-perk--bridge">
<h3>Summer Bridge</h3>
<p>Summer campers can lock in discounts for the entire school year and fast-track to <strong>{{< price path="loyalty.fall_bridge.fast_track_percent" plain="true" suffix="% off" >}}</strong> by enrolling in a monthly subscription by <strong>September 15</strong>.</p>
</article>

</div>
</section>

<section class="loyalty-cta">
<p>Questions? <a href="mailto:office@blueridgeboost.com?subject=Loyalty%20Tier%20Question">Email us</a>. <br>
Already a member? <a href="/account/#!/~/signin">Sign in</a> to see your current tier at checkout.</p>

<p><a href="/loyalty-terms/">Details: Program Terms and Conditions</a></p>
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
  --loy-gold: #ffd60a;
  --loy-on-dark: #e2e8f0;
  max-width: 1100px;
  margin: 0 auto 3rem;
  padding: 0;
  color: var(--loy-text);
}

/* Defensive overrides against any global `h2`/`h3` color rule leaking
   through the layout (the custom loyalty layout drops .content, but
   keep high-specificity white here so dark cards never lose contrast). */
.loyalty-page .loyalty-hero h2.loyalty-hero__headline::after {
  display: none !important;
}
.loyalty-page .loyalty-hero__sub,
.loyalty-page .loyalty-hero__pooling p {
  color: var(--loy-on-dark);
}

.loyalty-hero {
  margin: 0 0 2.5rem;
  padding: 2rem 1.75rem;
  background: linear-gradient(145deg, var(--loy-navy) 0%, #143a6b 100%);
  border-radius: 16px;
  color: #fff;
}

.loyalty-hero__eyebrow {
  margin: 0 0 0.5rem;
  color: var(--loy-gold);
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.loyalty-hero__headline {
  margin: 0 0 0.75rem;
  color: #fff;
  font-size: clamp(1.4rem, 3.5vw, 2rem);
  font-weight: 800;
  line-height: 1.2;
}

.loyalty-hero__sub {
  margin: 0 0 1.5rem;
  color: #c9d4e2;
  font-size: 1.05rem;
  line-height: 1.5;
}

.loyalty-hero__pooling {
  padding: 1rem 1.1rem;
  background: rgba(255, 255, 255, 0.07);
  border-left: 3px solid var(--loy-gold);
  border-radius: 8px;
}

.loyalty-hero__pooling-badge {
  display: inline-block;
  margin-bottom: 0.4rem;
  color: var(--loy-gold);
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.loyalty-hero__pooling p {
  margin: 0;
  color: #e3eaf3;
  font-size: 0.92rem;
  line-height: 1.55;
}

.loyalty-hero__pooling strong {
  color: #fff;
}

.loyalty-tiers,
.loyalty-perks,
.loyalty-eligibility {
  margin: 0 0 2.5rem;
}

.loyalty-tiers h2,
.loyalty-perks h2,
.loyalty-eligibility h2,
.loyalty-savings h2 {
  margin: 0 0 1rem;
  color: var(--loy-navy);
  font-size: 1.4rem;
  font-weight: 800;
}

.loyalty-eligibility h2 small {
  color: var(--loy-muted);
  font-size: 0.85rem;
  font-weight: 500;
}

.loyalty-tier-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}

.loyalty-tier {
  padding: 1.4rem 1.25rem;
  background: var(--loy-bg);
  border: 1px solid var(--loy-border);
  border-radius: 14px;
  box-shadow: 0 4px 14px rgba(11, 31, 63, 0.06);
}

.loyalty-tier--1 { border-top: 4px solid #6b8ab8; }
.loyalty-tier--2 { border-top: 4px solid var(--loy-blue); }
.loyalty-tier--3 { border-top: 4px solid var(--loy-navy); }

.loyalty-tier__name {
  margin: 0 0 0.25rem;
  color: var(--loy-navy);
  font-size: 1.1rem;
  font-weight: 800;
}

.loyalty-tier__percent {
  margin: 0 0 0.9rem;
  color: var(--loy-blue);
  font-size: 1.6rem;
  font-weight: 800;
  line-height: 1.1;
}

.loyalty-tier__percent small {
  color: var(--loy-muted);
  font-size: 0.72rem;
  font-weight: 600;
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

.loyalty-tier__paths li:last-child { border-bottom: none; }
.loyalty-tier__paths strong { color: var(--loy-navy); font-weight: 700; }
.loyalty-tier__paths small { display: block; margin-top: 0.15rem; color: var(--loy-muted); font-size: 0.78rem; }

/* Savings comparison card */
.loyalty-savings { margin: 0 0 2.5rem; }
.loyalty-savings__sub {
  margin: 0 0 1rem;
  color: var(--loy-muted);
  font-size: 0.95rem;
}
.loyalty-savings__sub strong { color: var(--loy-navy); }

.loyalty-savings__card {
  padding: 1rem 1.25rem 1.1rem;
  background: var(--loy-bg);
  border: 1px solid var(--loy-border);
  border-radius: 16px;
  box-shadow: 0 6px 22px rgba(11, 31, 63, 0.07);
}
.loyalty-savings__scroll { overflow-x: auto; }

.loyalty-savings__table {
  width: 100%;
  min-width: 620px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.92rem;
}
.loyalty-savings__table thead th {
  padding: 0.7rem 0.75rem;
  background: var(--loy-soft);
  color: var(--loy-navy);
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  text-align: center;
  border-bottom: 1px solid var(--loy-border);
}
.loyalty-savings__table thead th.col-item { text-align: left; }
.loyalty-savings__table thead th small {
  display: block;
  margin-top: 2px;
  color: var(--loy-muted);
  font-size: 0.74rem;
  font-weight: 700;
}
.loyalty-savings__table thead th.col-hi {
  background: #fff7d6;
  color: var(--loy-navy);
  border-top: 3px solid var(--loy-gold);
}
.loyalty-savings__table thead th.col-hi small { color: #8a6500; }

.loyalty-savings__table tbody th,
.loyalty-savings__table tbody td {
  padding: 0.9rem 0.75rem;
  border-bottom: 1px solid var(--loy-border);
  vertical-align: top;
  text-align: center;
}
.loyalty-savings__table tbody tr:last-child th,
.loyalty-savings__table tbody tr:last-child td { border-bottom: none; }
.loyalty-savings__table tbody th {
  text-align: left;
  color: var(--loy-navy);
  font-weight: 700;
}
.loyalty-savings__table .item-name {
  display: block;
  font-size: 0.98rem;
  line-height: 1.25;
}
.loyalty-savings__table .item-meta {
  display: block;
  margin-top: 3px;
  color: var(--loy-muted);
  font-size: 0.78rem;
  font-weight: 500;
}
.loyalty-savings__table td.is-standard {
  color: var(--loy-text);
  font-weight: 700;
}
.loyalty-savings__table td.col-hi {
  background: #fffbea;
}
.savings-price {
  display: block;
  color: var(--loy-navy);
  font-size: 1.05rem;
  font-weight: 800;
  line-height: 1.1;
}
.savings-badge {
  display: inline-block;
  margin-top: 5px;
  padding: 2px 8px;
  background: #e8f7ee;
  border-radius: 999px;
  color: #116934;
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.01em;
}
.savings-badge--hi {
  background: #d8f3e4;
  color: #0b5125;
}
.loyalty-savings__fine {
  margin: 0.7rem 0 0;
  color: var(--loy-muted);
  font-size: 0.78rem;
  font-style: italic;
  text-align: center;
}

/* Perks */
.loyalty-perks__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}

.loyalty-perk {
  padding: 1.4rem 1.25rem;
  background: var(--loy-bg);
  border: 1px solid var(--loy-border);
  border-radius: 14px;
}

.loyalty-perk--pause { border-left: 4px solid #ffd60a; }
.loyalty-perk--bridge { border-left: 4px solid var(--loy-blue); }

.loyalty-perk h3 {
  margin: 0 0 0.5rem;
  color: var(--loy-navy);
  font-size: 1.05rem;
  font-weight: 800;
}

.loyalty-perk p {
  margin: 0 0 0.5rem;
  color: var(--loy-text);
  font-size: 0.93rem;
  line-height: 1.55;
}

.loyalty-perk__micro {
  color: var(--loy-muted) !important;
  font-size: 0.82rem !important;
  font-style: italic;
}

/* Eligibility */
.loyalty-elig-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}

.loyalty-elig {
  padding: 1.4rem 1.25rem;
  background: var(--loy-bg);
  border: 1px solid var(--loy-border);
  border-radius: 14px;
}

.loyalty-elig--yes { border-top: 3px solid #10b981; }
.loyalty-elig--no  { border-top: 3px solid #e2787d; }

.loyalty-elig h3 {
  margin: 0 0 0.75rem;
  color: var(--loy-navy);
  font-size: 1rem;
  font-weight: 800;
}

.loyalty-elig ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.loyalty-elig li {
  padding: 0.4rem 0;
  border-bottom: 1px solid var(--loy-border);
  color: var(--loy-text);
  font-size: 0.9rem;
}

.loyalty-elig li:last-child { border-bottom: none; }

.loyalty-elig__note {
  margin: 0.8rem 0 0;
  padding: 0.6rem 0.75rem;
  background: var(--loy-soft);
  border-radius: 6px;
  color: var(--loy-text);
  font-size: 0.85rem;
  line-height: 1.5;
}

/* CTA + Terms */
.loyalty-cta {
  margin: 0 0 2rem;
  padding: 1rem 1.25rem;
  background: var(--loy-soft);
  border: 1px solid var(--loy-border);
  border-radius: 10px;
  text-align: center;
}

.loyalty-cta p {
  margin: 0 0 0.5rem;
  color: var(--loy-text);
  font-size: 0.95rem;
}

.loyalty-cta p:last-child { margin-bottom: 0; }
.loyalty-cta a { color: var(--loy-blue); font-weight: 600; }

@media (max-width: 760px) {
  .loyalty-tier-grid,
  .loyalty-perks__grid,
  .loyalty-elig-grid {
    grid-template-columns: 1fr;
  }
  .loyalty-savings__card { padding: 0.75rem 0.5rem 0.9rem; }
}
</style>
