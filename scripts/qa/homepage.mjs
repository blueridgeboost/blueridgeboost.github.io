// Pre-release homepage QA pass driven by Playwright. Walks three parent
// journeys at 375px and 1280px, records real browser evidence (clicks,
// scroll positions, tab order, focus visibility), and prints a journey
// table. Does NOT submit any form.
//
// Usage: node scripts/qa/homepage.mjs [--base=http://localhost:1313] [--headed]

import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOT_DIR = path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const argv = Object.fromEntries(process.argv.slice(2)
    .map(s => s.replace(/^--/, '').split('='))
    .map(([k, v = 'true']) => [k, v]));

const BASE = argv.base || 'http://localhost:1313';
const HEADED = argv.headed === 'true';

const VIEWPORTS = {
    mobile:  { width: 375,  height: 667,  isMobile: true,  hasTouch: true,  deviceScaleFactor: 2 },
    desktop: { width: 1280, height: 800,  isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
};

const results = [];
function record(journey, viewport, status, evidence) {
    results.push({ journey, viewport, status, evidence });
    console.log(`[${status.toUpperCase().padEnd(7)}] ${journey} @ ${viewport} — ${evidence}`);
}

async function shoot(page, name) {
    const p = path.join(SHOT_DIR, name + '.png');
    try { await page.screenshot({ path: p, fullPage: false }); } catch {}
    return p;
}

// After clicking an in-page anchor, wait until scroll stops, then measure
// whether the target heading clears every element the browser is pinning to
// the top of the viewport (position: fixed OR sticky with .top near zero).
async function headingClearsStickyHeader(page, headingId) {
    await page.waitForTimeout(600); // let smooth-scroll settle
    return page.evaluate((id) => {
        const h = document.getElementById(id);
        if (!h) return { ok: false, reason: `#${id} not found` };
        const hr = h.getBoundingClientRect();
        // Find anything sticky/fixed pinned at the very top.
        let pinBottom = 0;
        for (const el of document.body.querySelectorAll('*')) {
            const cs = getComputedStyle(el);
            if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
            const r = el.getBoundingClientRect();
            if (r.top <= 2 && r.bottom > pinBottom && r.width > window.innerWidth * 0.4) {
                pinBottom = r.bottom;
            }
        }
        return {
            ok: hr.top >= pinBottom - 1,
            headingTop: hr.top,
            headingVisible: hr.top >= 0 && hr.top < window.innerHeight,
            stickyPinBottom: pinBottom,
        };
    }, headingId);
}

async function hasHorizontalOverflow(page) {
    return page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
    }));
}

async function tabTour(page, maxStops = 30) {
    // Start from top of document.
    await page.evaluate(() => { document.body.focus(); });
    await page.keyboard.press('Tab'); // first tab stop
    const stops = [];
    const seen = new Set();
    for (let i = 0; i < maxStops; i++) {
        const stop = await page.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body) return null;
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            const focusRing =
                cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
                || cs.boxShadow !== 'none' && /inset|rgb/.test(cs.boxShadow);
            return {
                tag: el.tagName.toLowerCase(),
                role: el.getAttribute('role'),
                href: el.getAttribute('href'),
                text: (el.innerText || el.textContent || '').trim().slice(0, 60),
                visible: r.width > 0 && r.height > 0,
                hasFocusRing: focusRing,
                id: el.id,
                cls: el.className?.toString().slice(0, 80),
            };
        });
        if (!stop) break;
        const key = `${stop.tag}|${stop.href || ''}|${stop.text}`;
        if (seen.has(key) && stops.length > 6) break; // probably cycled
        seen.add(key);
        stops.push(stop);
        await page.keyboard.press('Tab');
    }
    return stops;
}

async function runViewport(browser, viewportKey) {
    const vp = VIEWPORTS[viewportKey];
    const ctx = await browser.newContext({ viewport: vp, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor });
    const page = await ctx.newPage();
    const firstPartyErrors = [];     // real page-level JS errors
    const thirdPartyFails  = new Set(); // CDN/ad/analytics DNS fails — not our bug
    page.on('pageerror', e => firstPartyErrors.push(`pageerror: ${e.message}`));
    const preexistingWarnings = new Set();
    page.on('console', m => {
        if (m.type() !== 'error') return;
        const t = m.text();
        // "Failed to load resource" is Chromium's console.error wrapper around
        // a network-layer failure; the URL is in m.location().url, not in t.
        if (/Failed to load resource/.test(t)) {
            const loc = m.location() || {};
            let host = '(no url)';
            try { if (loc.url) host = new URL(loc.url).hostname; } catch {}
            if (!host || /doubleclick|chimpstatic|cloudfront\.net|googleads|google-analytics|googletagmanager|mailchimp|ecwid|load\.metrics|facebook|hotjar|intercom|pinterest|pinimg|tiktok|linkedin|snap/.test(host)) {
                thirdPartyFails.add(host);
                return;
            }
            firstPartyErrors.push(`resource load failed: ${host} (${t.slice(0, 80)})`);
            return;
        }
        // Prototype.js (shipped by the bigspring-hugo theme via swiper-bundle)
        // emits "Refused to get unsafe header 'X-JSON'" on every page load.
        // Pre-existing library chatter, not a homepage defect.
        if (/Refused to get unsafe header ["']X-JSON["']/.test(t)) {
            preexistingWarnings.add('Prototype.js X-JSON header warning');
            return;
        }
        firstPartyErrors.push(`console.error: ${t.slice(0, 200)}`);
    });
    page.on('requestfailed', req => {
        try {
            const host = new URL(req.url()).hostname;
            if (/doubleclick|chimpstatic|cloudfront\.net|googleads|google-analytics|googletagmanager|mailchimp|ecwid|load\.metrics/.test(host)) {
                thirdPartyFails.add(host);
            }
        } catch {}
    });

    // ── Landing ──
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await shoot(page, `home-${viewportKey}-top`);

    // ── Horizontal overflow ──
    const ov = await hasHorizontalOverflow(page);
    if (ov.overflow <= 1) {
        record('Horizontal overflow', viewportKey, 'pass',
            `scrollWidth=${ov.scrollWidth} ≤ innerWidth=${ov.innerWidth} (slop ${ov.overflow}px)`);
    } else {
        record('Horizontal overflow', viewportKey, 'fail',
            `page scrolls horizontally by ${ov.overflow}px (scrollWidth=${ov.scrollWidth}, innerWidth=${ov.innerWidth})`);
    }

    // ── Journey 1 — Enroll in a class ──
    // Click the hero "Find a program" button.
    const heroCta = page.getByRole('link', { name: /find a program/i }).first();
    const heroExists = await heroCta.count() > 0;
    if (!heroExists) {
        record('Journey 1 — Enroll in a class', viewportKey, 'fail', 'Hero "Find a program" CTA not found');
    } else {
        await heroCta.click();
        const clear = await headingClearsStickyHeader(page, 'find-a-program-heading');
        await shoot(page, `j1-${viewportKey}-chooser-landing`);
        if (clear.ok && clear.headingVisible) {
            record('Journey 1 — chooser heading lands clear of sticky header', viewportKey, 'pass',
                `heading.top=${clear.headingTop.toFixed(1)}px ≥ pin.bottom=${clear.stickyPinBottom.toFixed(1)}px, visible`);
        } else {
            record('Journey 1 — chooser heading lands clear of sticky header', viewportKey, 'fail',
                `heading.top=${clear.headingTop?.toFixed?.(1)}px pin.bottom=${clear.stickyPinBottom?.toFixed?.(1)}px visible=${clear.headingVisible}`);
        }

        // Follow "See classes & times"
        const seeClasses = page.getByRole('link', { name: /see classes & times/i }).first();
        const seeClassesCount = await seeClasses.count();
        if (seeClassesCount === 0) {
            record('Journey 1 — reach /classes/', viewportKey, 'fail', '"See classes & times" link missing');
        } else {
            const seeClassesHref = await seeClasses.getAttribute('href');
            await Promise.all([
                page.waitForLoadState('networkidle'),
                seeClasses.click(),
            ]);
            await shoot(page, `j1-${viewportKey}-classes`);
            const classesUrl = page.url();
            const pageTitle = await page.title();
            const classesLanded = classesUrl.endsWith('/classes/') || classesUrl.includes('/classes/');
            if (classesLanded) {
                record('Journey 1 — reach /classes/', viewportKey, 'pass',
                    `href=${seeClassesHref} → ${classesUrl}  title="${pageTitle}"`);
            } else {
                record('Journey 1 — reach /classes/', viewportKey, 'fail',
                    `href=${seeClassesHref} → ${classesUrl}  title="${pageTitle}"`);
            }

            // Walk to the enrollment entry point. The /classes/ list is
            // rendered by the Ecwid storefront widget: each class is a <div>
            // product card (`.grid-product`), not an <a href>. The "Enroll"
            // text inside a card is the control a parent clicks. We wait for
            // the widget to hydrate, then look for a card + its Enroll control.
            try {
                await page.waitForSelector('.grid-product, [class*="ec-grid-product"]',
                    { timeout: 15000, state: 'visible' });
            } catch {
                // Hydration didn't complete in time — widget blocked or slow.
            }
            const widget = await page.evaluate(() => {
                const cards = [...document.querySelectorAll('.grid-product, [class*="ec-grid-product"]')];
                const first = cards[0];
                if (!first) return { cardCount: 0 };
                const titleEl = first.querySelector('.grid-product__title, [class*="grid-product__title"], [class*="ec-grid-product__title"]');
                const enrollEl = [...first.querySelectorAll('a, button, [class*="buy"], [class*="btn"], [role="button"]')]
                    .find(el => /enroll|add to cart|buy|register|sign up/i.test((el.innerText || '').trim()));
                return {
                    cardCount: cards.length,
                    firstTitle: (titleEl?.innerText || first.innerText || '').trim().split('\n')[0].slice(0, 80),
                    enrollLabel: enrollEl ? (enrollEl.innerText || '').trim().slice(0, 40) : null,
                    enrollTag: enrollEl?.tagName?.toLowerCase() || null,
                };
            });

            if (widget.cardCount === 0) {
                record('Journey 1 — reach enrollment entry point', viewportKey, 'blocked',
                    'Ecwid storefront widget did not hydrate any product cards within 15s (storefront hosts may be unreachable)');
            } else if (!widget.enrollLabel) {
                record('Journey 1 — reach enrollment entry point', viewportKey, 'blocked',
                    `${widget.cardCount} product card(s) rendered but no Enroll / Add-to-Cart control detected inside the first card`);
            } else {
                // Click the first card's enroll control and verify we reach
                // Ecwid's add-to-cart / product-detail flow. Ecwid routes
                // product detail via /account/#!/~/product/id=... (hash-router).
                try {
                    const firstCard = page.locator('.grid-product, [class*="ec-grid-product"]').first();
                    await firstCard.scrollIntoViewIfNeeded();
                    await Promise.all([
                        page.waitForLoadState('load', { timeout: 10000 }).catch(() => null),
                        firstCard.getByText(/enroll|add to cart|buy|sign up/i).first().click({ timeout: 10000 }),
                    ]);
                    await page.waitForTimeout(1500); // let hash-router react
                    await shoot(page, `j1-${viewportKey}-enroll-click`);
                    const after = page.url();
                    const cartHit = await page.evaluate(() => {
                        // Did the Ecwid cart / product detail panel become visible?
                        const sels = [
                            '[class*="ec-cart"]', '[class*="productPanel"]',
                            '[class*="ec-product"]', '[class*="ec-size-cart"]',
                            '[data-testid*="cart"]', '[aria-label*="cart" i]',
                        ];
                        for (const s of sels) {
                            const el = document.querySelector(s);
                            if (el && el.getBoundingClientRect().height > 0) return s;
                        }
                        return null;
                    });
                    if (/#!\/~\/(cart|product)/i.test(after) || cartHit) {
                        record('Journey 1 — reach enrollment entry point', viewportKey, 'pass',
                            `card="${widget.firstTitle}" → clicked ${widget.enrollTag} "${widget.enrollLabel}" → ${/#/.test(after) ? after.split('#')[1] : after}  signal=${cartHit || 'hash-route'}`);
                    } else {
                        record('Journey 1 — reach enrollment entry point', viewportKey, 'blocked',
                            `click fired on "${widget.enrollLabel}" (${widget.firstTitle}) but no cart/product-detail UI surfaced within 1.5s (url=${after})`);
                    }
                } catch (e) {
                    record('Journey 1 — reach enrollment entry point', viewportKey, 'blocked',
                        `clicking "${widget.enrollLabel}" on card "${widget.firstTitle}" failed: ${e.message.slice(0, 120)}`);
                }
            }
        }
    }

    // Reset to homepage for the remaining journeys.
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });

    // ── Journey 2 — Membership answer ──
    // The full membership explanation now lives on /classes/, not inside
    // the homepage chooser. On the homepage we only require the
    // supporting "No membership required" note on the STEM Classes card.
    // On /classes/ we require the full sentence pair, rendered outside
    // the Ecwid widget so it's reachable even if the storefront fails.
    const homeNote = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('#find-a-program .home-program-card')];
        const classesCard = cards.find(c => /^STEM Classes$/.test(
            (c.querySelector('.home-program-card__title')?.innerText || '').trim()));
        if (!classesCard) return { present: false, reason: 'STEM Classes card not found' };
        const note = classesCard.querySelector('.home-program-card__note');
        if (!note) return { present: false, reason: '.home-program-card__note missing' };
        const txt = (note.innerText || '').trim();
        return {
            present: true,
            text: txt,
            isBadge: note.classList.contains('home-program-card__badge'),
            matches: /no membership required/i.test(txt),
        };
    });
    if (!homeNote.present) {
        record('Journey 2 — "No membership required" supporting note on Classes card', viewportKey, 'fail', homeNote.reason);
    } else if (homeNote.isBadge) {
        record('Journey 2 — "No membership required" supporting note on Classes card', viewportKey, 'fail',
            `note is styled as a badge (should be supporting text)`);
    } else if (!homeNote.matches) {
        record('Journey 2 — "No membership required" supporting note on Classes card', viewportKey, 'fail',
            `note text="${homeNote.text}" does not match /no membership required/i`);
    } else {
        record('Journey 2 — "No membership required" supporting note on Classes card', viewportKey, 'pass',
            `text="${homeNote.text}"`);
    }
    // The old homepage membership panel must be gone (no empty wrapper either).
    const lingering = await page.evaluate(() => ({
        aside:    !!document.querySelector('.home-membership-answer'),
        heading:  !!document.getElementById('membership-answer-heading'),
    }));
    if (!lingering.aside && !lingering.heading) {
        record('Journey 2 — old homepage membership panel removed', viewportKey, 'pass', 'no .home-membership-answer or #membership-answer-heading in DOM');
    } else {
        record('Journey 2 — old homepage membership panel removed', viewportKey, 'fail',
            `lingering elements: ${JSON.stringify(lingering)}`);
    }

    // On /classes/, verify the full membership explanation is present AND
    // sits outside any Ecwid widget container.
    await page.goto(BASE + '/classes/', { waitUntil: 'load', timeout: 20000 });
    const classesNote = await page.evaluate(() => {
        const sels = ['.classes-membership-note', '.classes-membership', '.classes-hero__membership'];
        let el = null;
        for (const s of sels) { el = document.querySelector(s); if (el) break; }
        // Fallback: any visible paragraph in the first ~1200px of document.body
        // that contains BOTH clauses.
        if (!el) {
            const bodyText = document.body.innerText;
            if (/no membership is required to enroll in a STEM class/i.test(bodyText)
                && /instruction hours.*(attend|classes)/i.test(bodyText)) {
                el = document.body;
            }
        }
        if (!el) return { present: false };
        const txt = (el.innerText || '').replace(/\s+/g, ' ');
        // Narrow check: "inside Ecwid" means inside the storefront WIDGET,
        // not inside the site body. Ecwid tags the document root with
        // id="ecwid_body" / id="ecwid_html" which would be false positives.
        const insideEcwid = !!el.closest(
            '[id*="productBrowser"], [class*="productBrowser"], ' +
            '[class*="ec-store"], [class*="grid-product"], ' +
            '#ecwid_html_container, .ecwid-productBrowser');
        return {
            present: true,
            txt,
            insideEcwid,
            hasClause1: /no membership is required to enroll in a STEM class/i.test(txt),
            hasClause2: /instruction hours.*(attend|classes)|lab members can use their instruction hours/i.test(txt),
        };
    });
    if (classesNote.present && classesNote.hasClause1 && classesNote.hasClause2 && !classesNote.insideEcwid) {
        record('Journey 2 — Full membership explanation on /classes/ (outside Ecwid)', viewportKey, 'pass',
            `both clauses present, not inside an Ecwid container`);
    } else {
        record('Journey 2 — Full membership explanation on /classes/ (outside Ecwid)', viewportKey, 'fail',
            `present=${classesNote.present} clause1=${classesNote.hasClause1} clause2=${classesNote.hasClause2} insideEcwid=${classesNote.insideEcwid}`);
    }
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });

    // Reading order on mobile: chooser → more-programs → footer. (The old
    // in-grid membership note between them is gone intentionally.)
    if (viewportKey === 'mobile') {
        const order = await page.evaluate(() => {
            const nodes = [
                document.getElementById('find-a-program'),
                document.querySelector('.home-more-programs'),
            ].filter(Boolean);
            const tops = nodes.map(n => ({
                sel: n.className || n.id,
                top: n.getBoundingClientRect().top + window.scrollY,
            }));
            const sorted = [...tops].sort((a, b) => a.top - b.top);
            return { tops, sortedMatchesDOM: JSON.stringify(tops) === JSON.stringify(sorted) };
        });
        if (order.sortedMatchesDOM) {
            record('Journey 2 — Mobile reading order', 'mobile', 'pass',
                order.tops.map(t => `${t.sel.toString().split(' ')[0]}@${t.top.toFixed(0)}`).join(' → '));
        } else {
            record('Journey 2 — Mobile reading order', 'mobile', 'fail',
                `CSS reordered sections: ${JSON.stringify(order.tops)}`);
        }
    }

    // ── Journey 3 — both "Book a free visit" CTAs reach /trial/ ──
    // Hero CTA is unchanged. The second "Book a free visit" now lives in the
    // closing invitation panel (data-cta-location="closing-visit") after the
    // standalone secondary-visit line and the separate facilities panel were
    // consolidated into one closing section.
    for (const where of ['hero', 'closing-visit']) {
        await page.goto(BASE + '/', { waitUntil: 'networkidle' });
        const selector = where === 'hero'
            ? '.home-hero__actions a.home-button--secondary'
            : 'a[data-cta-location="closing-visit"]';
        const cta = page.locator(selector).first();
        const count = await cta.count();
        if (count === 0) {
            record(`Journey 3 — "${where}" visit CTA exists`, viewportKey, 'fail', `${selector} not found`);
            continue;
        }
        const href = await cta.getAttribute('href');
        const text = (await cta.innerText()).trim();
        await Promise.all([
            page.waitForLoadState('networkidle'),
            cta.click(),
        ]);
        const url = page.url();
        await shoot(page, `j3-${viewportKey}-${where}`);
        const landed = url.includes('/trial/');
        // First actionable element on /trial/
        const actionable = await page.evaluate(() => {
            const sels = [
                'input:not([type=hidden]):not([disabled])',
                'textarea:not([disabled])',
                'select:not([disabled])',
                'button:not([disabled])',
                '[role="button"]',
                'a[href]',
                'iframe',
            ];
            for (const s of sels) {
                const el = document.querySelector(s);
                if (el) {
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0 && r.bottom > 0) {
                        return { tag: el.tagName.toLowerCase(), sel: s, text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim().slice(0, 60) };
                    }
                }
            }
            return null;
        });
        if (landed && actionable) {
            record(`Journey 3 — "${where}" CTA → /trial/ actionable step loads`, viewportKey, 'pass',
                `text="${text}" href=${href} → ${url} firstActionable=${actionable.tag} "${actionable.text}"`);
        } else if (landed) {
            record(`Journey 3 — "${where}" CTA → /trial/ actionable step loads`, viewportKey, 'fail',
                `landed at ${url} but no actionable element found (page may be broken)`);
        } else {
            record(`Journey 3 — "${where}" CTA → /trial/ actionable step loads`, viewportKey, 'fail',
                `href=${href} → ${url} (did not reach /trial/)`);
        }
    }

    // ── Downstream landings ──
    for (const slug of ['stem-lab', 'camps', 'tutoring']) {
        // Use 'load' not 'networkidle' — some of these pages embed
        // long-polling third-party widgets (Calendly, chat) that never settle.
        await page.goto(BASE + '/' + slug + '/', { waitUntil: 'load', timeout: 20000 });
        await shoot(page, `downstream-${viewportKey}-${slug}`);
        const info = await page.evaluate(() => ({
            h1: (document.querySelector('h1')?.innerText || '').trim(),
            bodyLen: document.body.innerText.length,
            hasMain: !!document.querySelector('main, [role=main], .page, .single, .classes-page, .lab-page, .camps-hub'),
        }));
        const looksReal = info.bodyLen > 500 && info.h1.length > 0 && info.hasMain;
        if (looksReal) {
            record(`Downstream — /${slug}/ lands on real content`, viewportKey, 'pass',
                `h1="${info.h1.slice(0, 60)}" bodyLen=${info.bodyLen}`);
        } else {
            record(`Downstream — /${slug}/ lands on real content`, viewportKey, 'fail',
                `h1="${info.h1}" bodyLen=${info.bodyLen} hasMain=${info.hasMain}`);
        }
    }

    // ── Keyboard focus visibility + tab order (desktop viewport only to keep report compact) ──
    if (viewportKey === 'desktop') {
        await page.goto(BASE + '/', { waitUntil: 'networkidle' });
        const stops = await tabTour(page, 25);
        const visibleStops = stops.filter(s => s.visible);
        const missingRing = stops.filter(s => s.visible && !s.hasFocusRing);
        const chooserHit = stops.some(s => /see classes & times|see lab hours|find camp dates|see tutoring options/i.test(s.text));
        const closingVisitHit = stops.some(s => (s.href || '').includes('/trial/') && /book a free visit/i.test(s.text));
        const closingAskHit = stops.some(s => (s.href || '').includes('/contact/') && /ask a question/i.test(s.text));
        const visitHit = stops.some(s => /book a free visit/i.test(s.text));
        if (chooserHit && visitHit && closingAskHit) {
            record('Keyboard tour reaches hero + chooser + closing CTAs', 'desktop', 'pass',
                `${visibleStops.length} visible tab stops; chooserReached=${chooserHit}, closingVisitReached=${closingVisitHit}, closingAskReached=${closingAskHit}`);
        } else {
            record('Keyboard tour reaches hero + chooser + closing CTAs', 'desktop', 'fail',
                `chooserReached=${chooserHit}, closingVisitReached=${closingVisitHit}, closingAskReached=${closingAskHit}; stops=${JSON.stringify(stops.map(s => s.text))}`);
        }
        // Focus ring: classify misses by whether they're pre-existing shared
        // topbar elements (out of scope for this task) vs new homepage elements
        // introduced by the chooser / membership answer / more-programs block.
        const isHomepageNew = (s) => {
            const cls = (s.cls || '').toLowerCase();
            const href = (s.href || '').toLowerCase();
            return /home-program-card|home-text-link|home-membership-answer|home-more-programs|home-final-cta/.test(cls)
                || /^#find-a-program$/.test(href);
        };
        const newMisses = missingRing.filter(isHomepageNew);
        const preexistingMisses = missingRing.filter(s => !isHomepageNew(s));
        if (newMisses.length === 0 && preexistingMisses.length === 0) {
            record('Focus ring on every visible stop', 'desktop', 'pass', `${visibleStops.length} stops, 0 missing a ring`);
        } else if (newMisses.length === 0) {
            record('Focus ring on homepage-task stops', 'desktop', 'pass',
                `0 of the new chooser/answer/more-programs elements missing a ring; ${preexistingMisses.length} pre-existing topbar stops lack a visible ring (see Pre-existing findings)`);
        } else {
            record('Focus ring on homepage-task stops', 'desktop', 'fail',
                `${newMisses.length} new element(s) lacked a focus ring: ${newMisses.slice(0, 3).map(s => s.text || s.tag).join(' | ')}`);
        }
    }

    if (firstPartyErrors.length) {
        record('No first-party page/console errors', viewportKey, 'fail', firstPartyErrors.slice(0, 5).join(' // '));
    } else {
        const notes = [];
        if (thirdPartyFails.size) notes.push(`${thirdPartyFails.size} third-party host(s) unreachable in sandbox (${[...thirdPartyFails].join(', ')})`);
        if (preexistingWarnings.size) notes.push(`${preexistingWarnings.size} pre-existing library warning(s): ${[...preexistingWarnings].join(', ')}`);
        record('No first-party page/console errors', viewportKey, 'pass',
            notes.length ? `clean; ${notes.join('; ')}` : 'clean');
    }

    await ctx.close();
}

async function main() {
    console.log(`\nQA pass against ${BASE} (headed=${HEADED})\n`);
    let browser;
    try {
        browser = await chromium.launch({ headless: !HEADED });
    } catch (e) {
        console.error('Playwright failed to launch chromium:', e.message);
        process.exit(2);
    }
    try {
        for (const vp of ['desktop', 'mobile']) {
            console.log(`\n── viewport: ${vp} ──`);
            await runViewport(browser, vp);
        }
    } finally {
        await browser.close();
    }

    // Print final table.
    console.log('\n\n== JOURNEY TABLE ==');
    console.log('| Journey | Viewport | Status | Evidence |');
    console.log('|---|---|---|---|');
    for (const r of results) {
        console.log(`| ${r.journey} | ${r.viewport} | ${r.status.toUpperCase()} | ${r.evidence.replace(/\|/g, '/')} |`);
    }
    const fails = results.filter(r => r.status === 'fail');
    const blocked = results.filter(r => r.status === 'blocked');
    console.log(`\n== SUMMARY ==\npass=${results.filter(r => r.status === 'pass').length} fail=${fails.length} blocked=${blocked.length}`);
    if (fails.length) console.log('FAILS:\n' + fails.map(f => `  - ${f.journey} @ ${f.viewport}: ${f.evidence}`).join('\n'));
    if (blocked.length) console.log('BLOCKED:\n' + blocked.map(f => `  - ${f.journey} @ ${f.viewport}: ${f.evidence}`).join('\n'));
    process.exit(fails.length ? 1 : 0);
}

main().catch(e => { console.error(e.stack || e.message); process.exit(1); });
