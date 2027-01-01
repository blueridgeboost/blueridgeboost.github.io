---
title: "STEM Camps in Charlottesville | Blue Ridge Boost"
page_title: "Camps"
description: "Hands-on STEM camps in Charlottesville, VA for ages 6–12. Choose a one-day camp or a school-break adventure in robotics, coding, and engineering."
draft: false
layout: camps-hub
section: "camps"

keywords:
  - STEM camps Charlottesville
  - Blue Ridge Boost camps
  - robotics camps Charlottesville
  - coding camps for kids
  - one-day camps
  - winter break camps
  - spring break camps
  - summer camps
robots: "index, follow"
---

<div class="camps-hub">

<header class="camps-hub__intro">
<h1>STEM Camps in Charlottesville</h1>
<p class="camps-hub__intro-tagline">Build Robots &middot; Create Games &middot; Explore Engineering</p>
<p class="camps-hub__intro-desc">Camps for ages 6–12 on school days off, breaks, and summer.</p>
<p class="camps-hub__intro-meta"><span><strong>Summer:</strong> 9 AM – 4 PM (full day)</span><span class="camps-hub__intro-sep" aria-hidden="true">|</span><span><strong>Break camps:</strong> see each camp for schedule</span></p>
<p class="camps-hub__intro-reassure">Equipment included · No experience needed · Extended care from 8–9 AM and 4–5:30 PM for spring break and summer</p>
</header>

<section class="camps-hub__price-panel" aria-label="Camp pricing">
<table class="camps-hub__price-table">
<thead>
<tr><th scope="col">Camp</th><th scope="col">Half day</th><th scope="col">Full day</th></tr>
</thead>
<tbody>
<tr>
<th scope="row">Winter break (per day)</th>
<td>$115</td>
<td>$165</td>
</tr>
<tr>
<th scope="row">Spring break &amp; summer (per week)</th>
<td>{{< price "summer_camps.half_day.weekly_base" >}}</td>
<td>{{< price "summer_camps.full_day.weekly_base" >}}</td>
</tr>
</tbody>
</table>
<p class="camps-hub__price-note"><a href="/loyalty/">Loyalty savings</a> apply to half-day and full-day weeks for spring break and summer. For <a href="/summer-camps/">summer camps</a>, we automatically apply the better of your loyalty and multi-week rates.</p>
</section>

{{ partial "member-signin-badge.html" (dict "href" "/account/#!/~/signin") }}

<div class="camps-hub__grid">

<article class="camps-hub__card">
<h2>One-Day Camps</h2>
<p class="camps-hub__blurb">Turn a day off school into a day of discovery.</p>
<dl class="camps-hub__facts">
<div><dt>Dates</dt><dd>Jan. 4, 18 &amp; 19, 2027 · More dates available</dd></div>
<div><dt>Booking</dt><dd>Individual days</dd></div>
</dl>
<a class="camps-hub__action" href="/1-day-camps/">View Dates &amp; Register</a>
</article>

<article class="camps-hub__card">
<h2>Winter Break Camps</h2>
<p class="camps-hub__blurb">Keep curious minds engaged over winter break.</p>
<dl class="camps-hub__facts">
<div><dt>Dates</dt><dd>Dec. 21–24 &amp; 26–31, 2026</dd></div>
<div><dt>Booking</dt><dd>Daily or weekly (5 days)</dd></div>
</dl>
<a class="camps-hub__action" href="/winter-break-camps/">View Dates &amp; Register</a>
</article>

<article class="camps-hub__card">
<h2>Spring Break Camps</h2>
<p class="camps-hub__blurb">Choose a morning or afternoon camp in robotics, coding or game design. Pair two sessions for a full day.</p>
<dl class="camps-hub__facts">
<div><dt>Dates</dt><dd>Apr. 5–9, 2027</dd></div>
<div><dt>Booking</dt><dd>Full-day or half-day week</dd></div>
</dl>
<a class="camps-hub__action" href="/spring-break-camps/">Explore AM &amp; PM camps</a>
</article>

<article class="camps-hub__card">
<h2>Summer Camps</h2>
<p class="camps-hub__blurb">Choose a week, then pick a morning camp, an afternoon camp or both.</p>
<dl class="camps-hub__facts">
<div><dt>Dates</dt><dd>June 1 – August 6, 2027</dd></div>
<div><dt>Booking</dt><dd>Full-day or half-day week</dd></div>
</dl>
<a class="camps-hub__action" href="/summer-camps/">View Dates &amp; Register</a>
</article>

</div>

<aside class="camps-hub__help">
<div>
<strong>Not sure which camp fits?</strong>
<p>Tell us your child's age, interests, and schedule — we'll help you choose.</p>
</div>
<a class="camps-hub__help-btn" href="mailto:camps@blueridgeboost.com">Contact Us</a>
</aside>

</div>

<style>
/* ==========================================================================
   Camps hub — standalone styling, scoped to .camps-hub
   ========================================================================== */

.camps-hub-section {
  padding: 1.5rem 0 0.5rem;
}

.camps-hub {
  --hub-navy: #0b2545;
  --hub-blue: #3b6ba5;
  --hub-text: #0f1b2d;
  --hub-muted: #52657a;
  --hub-border: #d9e1ec;
  --hub-surface: #ffffff;
  --hub-soft: #f5f8fc;

  color: var(--hub-text);
}

.camps-hub__intro {
  margin: 0 auto 0;
  text-align: center;
}

.camps-hub__intro h1 {
  max-width: 1100px;
  margin: 0 auto 1rem;
  color: var(--hub-navy);
  font-size: clamp(1.75rem, 2.4vw, 2.25rem) !important;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.025em;
}

.camps-hub__intro-tagline {
  margin: 0 auto 0.75rem !important;
  color: var(--hub-navy);
  font-size: 1rem !important;
  font-weight: 600;
  line-height: 1.4;
}

.camps-hub__intro-desc {
  max-width: 950px;
  margin: 0 auto 1rem !important;
  color: var(--hub-muted);
  font-size: 1rem !important;
  font-weight: 400;
  line-height: 1.5;
}

.camps-hub__intro-meta {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: baseline;
  gap: 0.25rem 1rem;
  margin: 0 !important;
  color: var(--hub-muted);
  font-size: 0.9375rem !important;
  font-weight: 500;
  line-height: 1.5;
}

.camps-hub__intro-meta strong {
  color: var(--hub-navy);
  font-weight: 700;
}

.camps-hub__intro-sep {
  color: var(--hub-border);
}

.camps-hub__intro-reassure {
  margin: 0.6rem 0 0 !important;
  color: var(--hub-muted);
  font-size: 0.875rem !important;
  font-weight: 500;
  letter-spacing: 0.01em;
}

@media (max-width: 560px) {
  .camps-hub__intro-meta {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .camps-hub__intro-sep { display: none; }
}

.camps-hub__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.1rem;
  margin-bottom: 2rem;
}

/* Pricing panel */
.camps-hub__price-panel {
  max-width: 850px;
  margin: 1.5rem auto 1.75rem;
  padding: 1.25rem 1.5rem;
  background: #ffffff;
  border: 1px solid var(--hub-border);
  border-radius: 12px;
  box-shadow: 0 2px 10px rgba(11, 31, 63, 0.05);
  text-align: center;
}

.camps-hub__price-title {
  margin: 0 0 0.75rem !important;
  color: #0866E8;
  font-size: 0.9375rem !important;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.camps-hub__price-table {
  width: 100%;
  margin: 0;
  border-collapse: collapse;
  font-size: 0.9375rem !important;
  line-height: 1.4;
}

.camps-hub__price-table th,
.camps-hub__price-table td {
  padding: 0.75rem 0.65rem;
  border-bottom: 1px solid #e3e9f1;
}

.camps-hub__price-table thead th {
  color: var(--hub-muted);
  font-size: 0.875rem !important;
  font-weight: 600;
  text-align: center;
}

.camps-hub__price-table thead th:first-child {
  text-align: left;
}

.camps-hub__price-table tbody th {
  color: var(--hub-navy);
  font-size: 0.875rem !important;
  font-weight: 600;
  text-align: left;
  white-space: nowrap;
}

.camps-hub__price-table tbody td {
  color: var(--hub-navy);
  text-align: center;
  line-height: 1.2;
}

.camps-hub__price-table .was {
  display: block;
  margin-bottom: 0.1rem;
  color: var(--hub-muted);
  font-size: 0.8125rem !important;
  font-weight: 400;
  text-decoration: line-through;
  opacity: 0.7;
}

.camps-hub__price-table .now {
  display: block;
  color: var(--hub-navy);
  font-size: 1.125rem !important;
  font-weight: 800;
}

.camps-hub__price-table tbody tr:last-child th,
.camps-hub__price-table tbody tr:last-child td {
  border-bottom: none;
}

.camps-hub__price-note {
  margin: 0.75rem 0 0 !important;
  color: var(--hub-muted);
  font-size: 0.8125rem !important;
  line-height: 1.45;
}

.camps-hub__card {
  display: flex;
  flex-direction: column;
  padding: 2rem;
  background: var(--hub-surface);
  border: 1px solid var(--hub-border);
  border-radius: 14px;
  box-shadow: 0 4px 14px rgba(11, 31, 63, 0.06);
}

.camps-hub__card h2 {
  margin: 0 0 0.6rem !important;
  color: var(--hub-navy);
  font-size: 1.25rem !important;
  font-weight: 800;
  line-height: 1.25;
  letter-spacing: -0.015em;
}

.camps-hub__blurb {
  margin: 0 0 0.9rem !important;
  color: var(--hub-muted);
  font-size: 0.9375rem !important;
  line-height: 1.5;
}

.camps-hub__facts {
  display: grid;
  margin: 0 0 1.25rem;
  gap: 0.625rem;
  padding: 0.75rem 0;
  border-top: 1px solid var(--hub-border);
  border-bottom: 1px solid var(--hub-border);
}

.camps-hub__facts > div {
  display: grid;
  grid-template-columns: 90px minmax(0, 1fr);
  gap: 1.1rem;
  font-size: 0.9375rem !important;
  line-height: 1.4;
}

.camps-hub__facts dt {
  color: var(--hub-muted);
  font-weight: 600;
}

.camps-hub__facts dd {
  min-width: 0;
  margin: 0;
  color: var(--hub-text);
  font-weight: 650;
  overflow-wrap: anywhere;
}

.camps-hub__facts s {
  margin-right: 0.15rem;
  color: var(--hub-muted);
  font-weight: 400;
  opacity: 0.75;
}

.camps-hub__promo {
  margin: -0.4rem 0 1rem !important;
  color: #0866E8;
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.camps-hub__action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: auto;
  padding: 0.85rem 1.3rem;
  color: #fff;
  background: var(--hub-navy);
  border-radius: 10px;
  font-size: 1rem !important;
  font-weight: 700;
  line-height: 1.2;
  text-decoration: none;
  transition: background 0.2s ease, transform 0.15s ease;
}

.camps-hub__action:hover {
  background: var(--hub-blue);
  color: #fff;
  text-decoration: none;
  transform: translateY(-1px);
}

.camps-hub__help {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;
  padding: 1.25rem 1.75rem;
  background: var(--hub-soft);
  border: 1px solid var(--hub-border);
  border-radius: 14px;
}

.camps-hub__help strong {
  display: block;
  color: var(--hub-navy);
  font-size: 1rem;
  font-weight: 800;
}

.camps-hub__help p {
  margin: 0.2rem 0 0;
  color: var(--hub-muted);
  font-size: 0.9rem;
}

.camps-hub__help-btn {
  display: inline-flex;
  padding: 0.65rem 1.1rem;
  color: #fff;
  background: var(--hub-navy);
  border-radius: 10px;
  font-size: 0.9rem;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
}

.camps-hub__help-btn:hover {
  background: var(--hub-blue);
  color: #fff;
  text-decoration: none;
}

@media (max-width: 600px) {
  .camps-hub__grid {
    grid-template-columns: 1fr;
  }

  .camps-hub__help {
    flex-direction: column;
    align-items: stretch;
    text-align: center;
  }
}
</style>
