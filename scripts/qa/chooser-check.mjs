// Primary chooser verification for the 2×2 desktop + 1-col mobile layout,
// the per-card content rules, and the "No membership required" supporting
// note on the STEM Classes card. Captures:
//   - chooser-desktop.png: all four cards together at 1280px
//   - chooser-mobile.png:  full stacked chooser at 375px
//   - classes-to-lab-mobile.png: the Classes → Lab transition at 375px

import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOT_DIR  = path.join(__dirname, 'screenshots');

const EXPECTED_BADGES = {
    'STEM Classes': 'Ages 6+',
    'STEM Lab':     'Ages 6–18',
    'Camps':        'Ages 6–12',
    'Tutoring':     'Ages 8–18',
};
const EXPECTED_CTA_HREFS = {
    'STEM Classes': '/classes/',
    'STEM Lab':     '/stem-lab/',
    'Camps':        '/camps/',
    'Tutoring':     '/tutoring/',
};
const EXPECTED_ORDER = ['STEM Classes', 'STEM Lab', 'Camps', 'Tutoring'];

const results = [];
function record(status, msg) { results.push({ status, msg }); console.log(`[${status.toUpperCase().padEnd(5)}] ${msg}`); }

async function inspect(page) {
    return page.evaluate(() => {
        const cards = [...document.querySelectorAll('#find-a-program .home-program-card')];
        return cards.map(card => {
            const titleEl = card.querySelector('.home-program-card__title');
            const badges  = [...card.querySelectorAll('.home-program-card__badge')];
            const blurbs  = [...card.querySelectorAll('.home-program-card__blurb')];
            const note    = card.querySelector('.home-program-card__note');
            const cta     = card.querySelector('.home-program-card__cta, a.home-text-link');
            const legacy  = {
                desc:  !!card.querySelector('.home-program-card__description'),
                sched: !!card.querySelector('.home-program-card__schedule'),
            };
            const rect = card.getBoundingClientRect();
            const clipped = [];
            for (const el of card.querySelectorAll(
                '.home-program-card__title, .home-program-card__blurb, .home-program-card__badge, .home-program-card__note, .home-program-card__cta')) {
                if (el.scrollWidth > el.clientWidth + 1) {
                    clipped.push(`${el.className.split(' ')[0]} ${el.scrollWidth}>${el.clientWidth}`);
                }
            }
            return {
                title: (titleEl?.innerText || '').trim(),
                titleY: titleEl?.getBoundingClientRect().top,
                boldLeadY: blurbs[0]?.getBoundingClientRect().top,
                ctaY: cta?.getBoundingClientRect().top,
                ctaHref: cta?.getAttribute('href'),
                cardLeft: rect.left,
                cardTop: rect.top,
                badgeCount: badges.length,
                badgeLabel: badges[0]?.innerText.trim() || null,
                legacy,
                blurbCount: blurbs.length,
                blurbBoldHasStrong: !!blurbs[0]?.querySelector('strong'),
                hasNote: !!note,
                noteText: note ? (note.innerText || '').trim() : null,
                noteIsBadge: note ? note.classList.contains('home-program-card__badge') : false,
                clipped,
            };
        });
    });
}

async function runViewport(browser, name, width, height, isMobile, expectedCols) {
    const ctx = await browser.newContext({
        viewport: { width, height },
        isMobile, hasTouch: isMobile,
        deviceScaleFactor: isMobile ? 2 : 1,
    });
    const page = await ctx.newPage();
    await page.goto('http://localhost:1313/', { waitUntil: 'load' });
    await page.evaluate(() => {
        document.getElementById('find-a-program')?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    await page.waitForTimeout(400);

    const cards = await inspect(page);

    // DOM + visual order.
    const names = cards.map(c => c.title);
    if (JSON.stringify(names) === JSON.stringify(EXPECTED_ORDER)) {
        record('pass', `[${name}] card order = ${names.join(' | ')}`);
    } else {
        record('fail', `[${name}] card order = ${names.join(' | ')} (expected ${EXPECTED_ORDER.join(' | ')})`);
    }

    // Column count via unique .cardLeft values.
    const leftColumns = [...new Set(cards.map(c => Math.round(c.cardLeft)))].length;
    if (leftColumns === expectedCols) {
        record('pass', `[${name}] grid is ${expectedCols}-column (distinct cardLeft values = ${leftColumns})`);
    } else {
        record('fail', `[${name}] grid has ${leftColumns} column(s), expected ${expectedCols}`);
    }

    // Age badges.
    for (const [title, expected] of Object.entries(EXPECTED_BADGES)) {
        const c = cards.find(x => x.title === title);
        if (!c) { record('fail', `[${name}] card "${title}" missing`); continue; }
        if (c.badgeCount !== 1) {
            record('fail', `[${name}] "${title}" has ${c.badgeCount} badge(s)`);
        } else if (c.badgeLabel !== expected) {
            record('fail', `[${name}] "${title}" badge="${c.badgeLabel}" expected="${expected}"`);
        } else {
            record('pass', `[${name}] "${title}" badge="${expected}"`);
        }
    }

    // CTA destinations.
    for (const [title, expected] of Object.entries(EXPECTED_CTA_HREFS)) {
        const c = cards.find(x => x.title === title);
        if (!c) continue;
        if (c.ctaHref === expected) {
            record('pass', `[${name}] "${title}" CTA href=${expected}`);
        } else {
            record('fail', `[${name}] "${title}" CTA href=${c.ctaHref} expected=${expected}`);
        }
    }

    // Legacy description/schedule gone + two blurbs with bold first.
    const anyLegacy = cards.filter(c => c.legacy.desc || c.legacy.sched);
    if (anyLegacy.length === 0) record('pass', `[${name}] no legacy __description or __schedule nodes`);
    else record('fail', `[${name}] legacy nodes present on: ${anyLegacy.map(c=>c.title).join(', ')}`);

    const blurbBad = cards.filter(c => c.blurbCount !== 2 || !c.blurbBoldHasStrong);
    if (blurbBad.length === 0) record('pass', `[${name}] every card has 2 blurbs with a bold first line`);
    else record('fail', `[${name}] blurb structure issues: ${blurbBad.map(c => `${c.title}(count=${c.blurbCount},bold=${c.blurbBoldHasStrong})`).join('; ')}`);

    // Supporting note: only on STEM Classes, not styled as a badge.
    for (const c of cards) {
        const shouldHave = c.title === 'STEM Classes';
        if (shouldHave) {
            if (!c.hasNote) record('fail', `[${name}] STEM Classes is missing the supporting note`);
            else if (c.noteIsBadge) record('fail', `[${name}] STEM Classes note is styled as a badge`);
            else if (!/no membership required/i.test(c.noteText)) record('fail', `[${name}] STEM Classes note text="${c.noteText}"`);
            else record('pass', `[${name}] STEM Classes supporting note = "${c.noteText}" (not a badge)`);
        } else if (c.hasNote) {
            record('fail', `[${name}] "${c.title}" unexpectedly has a supporting note`);
        }
    }

    // Clipping.
    const clipped = cards.filter(c => c.clipped.length > 0);
    if (clipped.length === 0) record('pass', `[${name}] no clipped text/CTA`);
    else record('fail', `[${name}] clipped: ${clipped.map(c => `${c.title}: ${c.clipped.join(' / ')}`).join(' | ')}`);

    // Alignment: per-row on desktop (2×2), skipped on mobile 1-col.
    if (!isMobile) {
        // Group cards by cardTop (rows). 2 rows of 2.
        const rows = new Map();
        for (const c of cards) {
            const key = Math.round(c.cardTop);
            if (!rows.has(key)) rows.set(key, []);
            rows.get(key).push(c);
        }
        const rowKeys = [...rows.keys()].sort((a, b) => a - b);
        if (rowKeys.length !== 2) {
            record('fail', `[${name}] expected 2 rows (2×2), found ${rowKeys.length}`);
        } else {
            for (let i = 0; i < rowKeys.length; i++) {
                const row = rows.get(rowKeys[i]);
                const names = row.map(c => c.title).join(' + ');
                if (row.length !== 2) { record('fail', `[${name}] row ${i+1} has ${row.length} cards: ${names}`); continue; }
                const titleSpread = Math.abs(row[0].titleY - row[1].titleY);
                const leadSpread  = Math.abs(row[0].boldLeadY - row[1].boldLeadY);
                const ctaSpread   = Math.abs(row[0].ctaY - row[1].ctaY);
                const ok = titleSpread <= 1 && leadSpread <= 1 && ctaSpread <= 1;
                if (ok) {
                    record('pass', `[${name}] row ${i+1} (${names}) titles/leads/CTAs aligned (spreads: ${titleSpread.toFixed(1)}/${leadSpread.toFixed(1)}/${ctaSpread.toFixed(1)}px)`);
                } else {
                    record('fail', `[${name}] row ${i+1} (${names}) misaligned: titleΔ=${titleSpread.toFixed(1)}, leadΔ=${leadSpread.toFixed(1)}, ctaΔ=${ctaSpread.toFixed(1)}px`);
                }
            }
        }
    }

    // Screenshots
    if (!isMobile) {
        await page.locator('#find-a-program').screenshot({
            path: path.join(SHOT_DIR, `chooser-${name}.png`),
        });
    } else {
        await page.locator('#find-a-program').screenshot({
            path: path.join(SHOT_DIR, `chooser-${name}.png`),
        });
        // Classes → Lab transition: crop around the end of card 1 and start of card 2.
        const clip = await page.evaluate(() => {
            const cards = [...document.querySelectorAll('#find-a-program .home-program-card')];
            if (cards.length < 2) return null;
            const c1 = cards[0].getBoundingClientRect();
            const c2 = cards[1].getBoundingClientRect();
            const top = (c1.bottom + window.scrollY) - 220;
            const bottom = (c2.top + window.scrollY) + 320;
            return { x: 0, y: Math.max(0, top), width: window.innerWidth, height: bottom - top };
        });
        if (clip) {
            await page.screenshot({ path: path.join(SHOT_DIR, 'classes-to-lab-mobile.png'), fullPage: true, clip });
        }
    }

    await ctx.close();
}

const browser = await chromium.launch();
try {
    // Desktop: 2×2. Use a tall viewport so the section screenshot captures
    // both rows plus CTAs.
    await runViewport(browser, 'desktop', 1280, 1700, false, 2);
    // Mobile: 1-col.
    await runViewport(browser, 'mobile',  375, 667, true, 1);
} finally { await browser.close(); }

const fails = results.filter(r => r.status === 'fail').length;
console.log(`\n== chooser-check summary ==  pass=${results.length - fails}  fail=${fails}`);
for (const f of results.filter(r => r.status === 'fail')) console.log('  - ' + f.msg);
process.exit(fails ? 1 : 0);
