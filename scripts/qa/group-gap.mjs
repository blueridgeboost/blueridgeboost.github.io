// Capture the vertical gap between the end of the primary 2x2 chooser
// (last-row cards on desktop: Camps + Tutoring; on mobile: just Tutoring)
// and the start of the specialty cards below.

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:61044';
const OUT = 'scripts/qa/screenshots';
mkdirSync(OUT, { recursive: true });

async function measure(page) {
  return page.evaluate(() => {
    const primary = [...document.querySelectorAll('.home-program-grid--four .home-program-card')];
    const specialty = [...document.querySelectorAll('.home-more-programs__grid .home-more-programs__item')];
    const primaryTops = primary.map(el => el.getBoundingClientRect().top + window.scrollY);
    const bottomRowTop = Math.max(...primaryTops);
    const lastPrimaryRect = primary[primary.length - 1].getBoundingClientRect();
    const lastPrimaryBottom = lastPrimaryRect.bottom + window.scrollY;
    const specialtyRects = specialty.map(el => el.getBoundingClientRect());
    const firstTop = Math.min(...specialtyRects.map(r => r.top));
    const firstRowBottom = Math.max(
      ...specialtyRects.filter(r => r.top === firstTop).map(r => r.bottom + window.scrollY)
    );
    const gridRect = document.querySelector('.home-program-grid--four').getBoundingClientRect();
    return {
      bottomRowTop,
      lastPrimaryBottom,
      firstSpecialtyTop: firstTop + window.scrollY,
      firstRowBottom,
      gridLeft: gridRect.left,
      gridWidth: gridRect.width,
    };
  });
}

async function capture({ width, label }) {
  const browser = await chromium.launch();
  // Big initial viewport height so the whole page renders in one piece.
  const ctx = await browser.newContext({ viewport: { width, height: 4000 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'load', timeout: 20000 });
  await page.waitForSelector('.home-program-grid--four .home-program-card', { timeout: 10000 });
  await page.waitForSelector('.home-more-programs__grid .home-more-programs__item', { timeout: 10000 });
  await page.waitForTimeout(300);

  const m = await measure(page);
  const gap = m.firstSpecialtyTop - m.lastPrimaryBottom;

  // Scroll so the bottom primary row sits 20px below viewport top.
  const scrollY = Math.max(0, m.bottomRowTop - 20);
  await page.evaluate((y) => window.scrollTo(0, y), scrollY);
  await page.waitForTimeout(150);

  // Re-measure after scroll in viewport coords.
  const v = await page.evaluate(() => {
    const primary = [...document.querySelectorAll('.home-program-grid--four .home-program-card')];
    const specialty = [...document.querySelectorAll('.home-more-programs__grid .home-more-programs__item')];
    const primaryTops = primary.map(el => el.getBoundingClientRect().top);
    const bottomRowTop = Math.max(...primaryTops);
    const specialtyRects = specialty.map(el => el.getBoundingClientRect());
    const firstTop = Math.min(...specialtyRects.map(r => r.top));
    const firstRowBottom = Math.max(
      ...specialtyRects.filter(r => r.top === firstTop).map(r => r.bottom)
    );
    const gridRect = document.querySelector('.home-program-grid--four').getBoundingClientRect();
    return { bottomRowTop, firstRowBottom, gridLeft: gridRect.left, gridWidth: gridRect.width };
  });

  const clip = {
    x: Math.max(0, v.gridLeft - 16),
    y: Math.max(0, v.bottomRowTop - 20),
    width: Math.min(width, v.gridWidth + 32),
    height: v.firstRowBottom - v.bottomRowTop + 40,
  };

  const out = `${OUT}/group-gap-${label}.png`;
  await page.screenshot({ path: out, clip });
  console.log(`[${label} ${width}px] gap=${gap.toFixed(1)}px -> ${out}`);
  await browser.close();
  return gap;
}

const desktopGap = await capture({ width: 1280, label: 'desktop' });
const mobileGap = await capture({ width: 375, label: 'mobile' });

const pass = desktopGap >= 28 && mobileGap >= 20;
console.log(pass ? 'PASS: visible gap at both widths' : 'FAIL: gap too small');
process.exit(pass ? 0 : 1);
