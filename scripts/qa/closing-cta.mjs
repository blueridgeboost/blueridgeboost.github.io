// Verify the consolidated closing invitation: new heading/body, primary
// "Book a free visit" button → /trial/, secondary "Ask a question" text link
// → /contact/, no remaining standalone secondary-visit CTA, no separate
// campus-zoning facilities panel above it.

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:1313';
const OUT = 'scripts/qa/screenshots';
mkdirSync(OUT, { recursive: true });

async function capture({ width, label }) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width, height: 4000 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'load', timeout: 20000 });
  await page.waitForSelector('.home-final-cta__panel', { timeout: 10000 });
  await page.waitForTimeout(300);

  const info = await page.evaluate(() => {
    const panels = document.querySelectorAll('.home-final-cta');
    const campus = document.querySelector('.campus-zoning');
    const oldSecondaryVisit = document.querySelector('.home-secondary-visit, .home-secondary-visit__cta');
    const oldEyebrow = document.querySelector('.home-final-cta__eyebrow');
    const title = document.querySelector('.home-final-cta__title')?.textContent.trim();
    const body = document.querySelector('.home-final-cta p')?.textContent.trim();
    const primary = document.querySelector('.home-final-cta a[data-cta-location="closing-visit"]');
    const secondary = document.querySelector('.home-final-cta a[data-cta-location="closing-ask"]');
    const panelRect = document.querySelector('.home-final-cta__panel')?.getBoundingClientRect();
    const titleRect = document.querySelector('.home-final-cta__title')?.getBoundingClientRect();
    const actions = document.querySelector('.home-final-cta__actions');
    const actionsRect = actions?.getBoundingClientRect();
    const bodyRect = document.querySelector('.home-final-cta p')?.getBoundingClientRect();
    const actionsChildren = actions ? [...actions.children].map(c => ({
      text: c.textContent.trim().replace(/\s+/g, ' '),
      href: c.getAttribute('href'),
      cls: c.className,
    })) : [];
    return {
      panelCount: panels.length,
      campusPresent: !!campus,
      oldSecondaryVisitPresent: !!oldSecondaryVisit,
      oldEyebrowPresent: !!oldEyebrow,
      title,
      body,
      primaryText: primary?.textContent.trim().replace(/\s+/g, ' '),
      primaryHref: primary?.getAttribute('href'),
      secondaryText: secondary?.textContent.trim().replace(/\s+/g, ' '),
      secondaryHref: secondary?.getAttribute('href'),
      panelHeight: panelRect?.height,
      titleFontSize: parseFloat(getComputedStyle(document.querySelector('.home-final-cta__title')).fontSize),
      panelPaddingTop: parseFloat(getComputedStyle(document.querySelector('.home-final-cta__panel')).paddingTop),
      actionsChildren,
      actionsBelowBody: (actionsRect && bodyRect) ? actionsRect.top >= bodyRect.bottom - 2 : null,
      actionsFirstIsBookVisit: actionsChildren[0]?.href === '/trial/',
    };
  });

  console.log(`\n[${label} ${width}px]`);
  console.log(JSON.stringify(info, null, 2));

  // Screenshot the closing panel.
  const out = `${OUT}/closing-cta-${label}.png`;
  await page.locator('.home-final-cta').screenshot({ path: out });
  console.log(`  saved: ${out}`);

  await browser.close();
  return info;
}

const d = await capture({ width: 1280, label: 'desktop' });
const m = await capture({ width: 375, label: 'mobile' });

const checks = [
  ['Exactly one closing panel (desktop)', d.panelCount === 1],
  ['Exactly one closing panel (mobile)', m.panelCount === 1],
  ['Campus-zoning panel removed from homepage (desktop)', d.campusPresent === false],
  ['Campus-zoning panel removed from homepage (mobile)', m.campusPresent === false],
  ['Standalone secondary-visit CTA removed (desktop)', d.oldSecondaryVisitPresent === false],
  ['Standalone secondary-visit CTA removed (mobile)', m.oldSecondaryVisitPresent === false],
  ['"Need help choosing?" eyebrow removed', d.oldEyebrowPresent === false],
  ['Heading = "Visit our STEM center"', d.title === 'Visit our STEM center'],
  ['Body mentions 2171 Ivy Rd', (d.body || '').includes('2171 Ivy Rd')],
  ['Primary button → /trial/', d.primaryHref === '/trial/'],
  ['Primary button text = "Book a free visit →"', /^Book a free visit/.test(d.primaryText)],
  ['Secondary link → /contact/', d.secondaryHref === '/contact/'],
  ['Secondary link text = "Ask a question →"', /^Ask a question/.test(d.secondaryText)],
  ['Heading font-size reduced (desktop <= 40px)', d.titleFontSize <= 40],
  ['Panel padding reduced (desktop <= 44px)', d.panelPaddingTop <= 44],
  ['"Browse every class" button removed', !d.actionsChildren.some(c => (c.text || '').toLowerCase().includes('browse every class'))],
  ['Mobile: actions stacked below body', m.actionsBelowBody === true],
  ['Mobile: "Book a free visit" is first action', m.actionsFirstIsBookVisit === true],
];

let fail = 0;
console.log('');
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) fail++;
}
console.log(`\n${fail === 0 ? 'ALL PASS' : `${fail} FAIL`}`);
process.exit(fail === 0 ? 0 : 1);
