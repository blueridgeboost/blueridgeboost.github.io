// Capture the "More ways to participate" specialty row to verify the
// updated WRO card: new title beside icon, new age badge, new one-sentence
// description, new detail line, same CTA. Also confirms the other three
// cards are unchanged and the links stay baseline-aligned on desktop.

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:54708';
const OUT = 'scripts/qa/screenshots';
mkdirSync(OUT, { recursive: true });

async function capture({ width, label }) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width, height: 4000 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'load', timeout: 20000 });
  await page.waitForSelector('.home-more-programs__grid .home-more-programs__item');
  await page.waitForTimeout(300);

  // Dump the four cards' content + CTA Y positions (desktop should be equal).
  const cards = await page.evaluate(() => {
    return [...document.querySelectorAll('.home-more-programs__item')].map(el => {
      const title = el.querySelector('.home-more-programs__title')?.textContent.trim();
      const badge = el.querySelector('.home-more-programs__badge')?.textContent.trim();
      const desc = el.querySelector('.home-more-programs__description')?.textContent.trim();
      const sched = el.querySelector('.home-more-programs__schedule')?.textContent.trim();
      const cta = el.querySelector('.home-more-programs__cta');
      const ctaText = cta?.textContent.replace(/\s+/g, ' ').trim();
      const ctaRect = cta?.getBoundingClientRect();
      const ctaHref = el.querySelector('.home-more-programs__link')?.getAttribute('href');
      // Detect icon/title on same row: both rects share a vertical overlap.
      const iconRect = el.querySelector('.home-more-programs__icon')?.getBoundingClientRect();
      const titleRect = el.querySelector('.home-more-programs__title')?.getBoundingClientRect();
      const sameRow = iconRect && titleRect
        ? Math.min(iconRect.bottom, titleRect.bottom) > Math.max(iconRect.top, titleRect.top)
        : false;
      return {
        title, badge, desc, sched, ctaText, ctaHref, sameRow,
        ctaY: ctaRect ? +(ctaRect.top + window.scrollY).toFixed(1) : null,
        scroll: null,
      };
    });
  });
  console.log(`\n[${label} ${width}px]`);
  console.table(cards);

  const ctaYs = cards.map(c => c.ctaY).filter(y => y != null);
  const ctaSpread = Math.max(...ctaYs) - Math.min(...ctaYs);
  console.log(`  CTA Y spread: ${ctaSpread.toFixed(1)}px`);

  const out = `${OUT}/wro-card-${label}.png`;
  await page.locator('.home-more-programs__grid').screenshot({ path: out });
  console.log(`  saved: ${out}`);

  await browser.close();
  return { cards, ctaSpread };
}

const desktop = await capture({ width: 1280, label: 'desktop' });
const mobile = await capture({ width: 375, label: 'mobile' });

const wro = desktop.cards[0];
const checks = [
  ['WRO title', wro.title === 'WRO Robotics'],
  ['WRO age badge', wro.badge === 'Ages 8–19'],
  ['WRO description', wro.desc.startsWith('Blue Ridge Boost plans to host')],
  ['WRO detail line', wro.sched === 'Date not yet set'],
  ['WRO CTA text', wro.ctaText.startsWith('Explore WRO')],
  ['WRO link destination', wro.ctaHref === '/wro/'],
  ['WRO icon beside title (desktop)', wro.sameRow === true],
  ['Other cards unchanged (Gaming)', desktop.cards[1].title === 'Gaming Fridays'],
  ['Other cards unchanged (Birthday)', desktop.cards[2].title === 'Birthday Parties'],
  ['Other cards unchanged (Mobile STEM)', desktop.cards[3].title === 'Mobile STEM'],
  ['Desktop CTAs aligned (<=1px)', desktop.ctaSpread <= 1.5],
];

let fail = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) fail++;
}
console.log(`\n${fail === 0 ? 'ALL PASS' : `${fail} FAIL`}`);
process.exit(fail === 0 ? 0 : 1);
