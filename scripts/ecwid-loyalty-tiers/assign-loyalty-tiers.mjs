// Ecwid Loyalty Tier Assignment — Node port of assign_loyalty_tiers.py.
// Wired into npm (loyalty-dry / loyalty-apply / loyalty-sync) using the
// same pattern as scripts/rosters/all-classes.mjs — this script is
// invoked directly with `node`.
//
// For store 106136041:
//   1. Creates the three loyalty customer groups if missing.
//   2. Groups the last 12 months of PAID orders into HOUSEHOLDS using three
//      overlapping signals (address, lastname+zip, fullname), fuzzy-merged.
//   3. Assigns every email in a qualifying household to the same tier,
//      creating an Ecwid customer record for past guest checkouts.
//
// Mode is the first positional CLI arg:
//   dry    DRY_RUN=true,  SYNC_LOYALTY=false  (default — reads only)
//   apply  DRY_RUN=false, SYNC_LOYALTY=false  (recurring run; NEVER_DOWNGRADE honored)
//   sync   DRY_RUN=false, SYNC_LOYALTY=true   (one-time clean migration — allows downgrades + pruning)

import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Papa from 'papaparse';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
dotenv.config({ path: path.join(process.cwd(), '..', '.env') });

// ── Mode flag ─────────────────────────────────────────────────────────────
const MODE = (process.argv[2] || 'dry').toLowerCase();
const MODES = {
    dry:   { DRY_RUN: true,  SYNC_LOYALTY: false },
    apply: { DRY_RUN: false, SYNC_LOYALTY: false },
    sync:  { DRY_RUN: false, SYNC_LOYALTY: true  },
};
if (!MODES[MODE]) {
    console.error(`Unknown mode "${MODE}". Expected: dry | apply | sync`);
    process.exit(2);
}
const { DRY_RUN, SYNC_LOYALTY } = MODES[MODE];
const NEVER_DOWNGRADE = true;
const CREATE_MISSING_ACCOUNTS = true;

// ── Configuration ─────────────────────────────────────────────────────────
const STORE_ID = process.env.ECWID_STORE_ID || '106136041';
const TOKEN    = process.env.ECWID_REST_SECRET;

const LOYALTY_TIERS = [
    ['Explorer - 3% Off',    750],
    ['Builder - 9% Off',    1500],
    ['Innovator - 15% Off', 2500],
];
const PROTECTED_GROUP_IDS = new Set([24921001, 25189501]); // Owner, Free

const WINDOW_DAYS = 365;
const EXTERNAL_SPEND_CSV = process.env.EXTERNAL_SPEND_CSV
    || path.join(__dirname, 'external_spend.csv');

// Fuzzy-match thresholds (Ratcliff-Obershelp ratio; matches difflib).
// Generous on purpose — business preference is pool a legitimate household
// at the right tier rather than split it across emails.
const FUZZY_ADDR_THRESHOLD = 0.88;
const FUZZY_NAME_THRESHOLD = 0.90;
const ZIP_LEN = 5;

const BASE = `https://app.ecwid.com/api/v3/${STORE_ID}`;
const HEADERS = { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' };
const PAGE_SIZE = 100;
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_RETRIES = 5;

// ── HTTP with backoff ─────────────────────────────────────────────────────

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function request(method, pathSuffix, { params, body } = {}) {
    const url = new URL(BASE + (pathSuffix.startsWith('/') ? pathSuffix : '/' + pathSuffix));
    if (params) {
        for (const [k, v] of Object.entries(params)) {
            if (v === undefined || v === null) continue;
            url.searchParams.set(k, String(v));
        }
    }
    const opts = { method, headers: { ...HEADERS } };
    if (body !== undefined) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
    }
    let resp;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        resp = await fetch(url, opts);
        if (!RETRY_STATUSES.has(resp.status)) break;
        const wait = Math.round(1500 * Math.pow(1.5, attempt));
        console.error(`  ! ${resp.status} on ${method} ${pathSuffix} — retry in ${wait}ms`);
        await sleep(wait);
    }
    if (!resp.ok) {
        const text = await resp.text();
        throw new Error(`${method} ${pathSuffix} → ${resp.status}: ${text.slice(0, 300)}`);
    }
    if (resp.status === 204) return {};
    const txt = await resp.text();
    return txt ? JSON.parse(txt) : {};
}

const apiGet  = (p, params)      => request('GET',  p, { params });
const apiPost = (p, body)        => request('POST', p, { body });
const apiPut  = (p, body)        => request('PUT',  p, { body });

async function* paginate(pathSuffix, extra = {}) {
    let offset = 0;
    while (true) {
        const page = await apiGet(pathSuffix, { ...extra, limit: PAGE_SIZE, offset });
        const items = page.items || [];
        if (items.length === 0) return;
        for (const it of items) yield it;
        if (items.length < PAGE_SIZE) return;
        offset += PAGE_SIZE;
    }
}

// ── Normalization helpers ─────────────────────────────────────────────────

const normEmail = (e) => (e || '').trim().toLowerCase();

// Common US street-type / directional / unit abbreviations collapsed to a
// canonical short form so "123 Main Street" and "123 Main St" match.
const STREET_ABBREV = {
    street: 'st', str: 'st',
    avenue: 'ave', av: 'ave',
    road: 'rd',
    boulevard: 'blvd', blv: 'blvd', boul: 'blvd',
    drive: 'dr',
    lane: 'ln',
    court: 'ct',
    circle: 'cir',
    place: 'pl',
    terrace: 'ter',
    parkway: 'pkwy',
    highway: 'hwy',
    trail: 'trl',
    square: 'sq',
    apartment: 'apt',
    suite: 'ste',
    number: 'apt',
    north: 'n', south: 's', east: 'e', west: 'w',
    northeast: 'ne', northwest: 'nw',
    southeast: 'se', southwest: 'sw',
};

function tokens(s) {
    return ((s || '').toLowerCase().match(/[a-z0-9]+/g)) || [];
}

function zip5(postal) {
    return (postal || '').replace(/\D/g, '').slice(0, ZIP_LEN);
}

function normAddress(street, city, state, postal) {
    const streetWords = tokens(street).map(w => STREET_ABBREV[w] ?? w);
    const cityWords   = tokens(city);
    const stateNorm   = (state || '').trim().toLowerCase();
    const parts = [
        streetWords.join(' '),
        cityWords.join(' '),
        stateNorm,
        zip5(postal),
    ].filter(Boolean);
    return parts.join('|');
}

function normLastname(last) {
    return tokens(last).join(' ');
}

function normFirstname(first) {
    const t = tokens(first);
    return t[0] || '';
}

// ── Ratcliff-Obershelp similarity (matches Python difflib.SequenceMatcher) ──
//
// Python's SequenceMatcher.ratio() is 2*M / (len(a)+len(b)), where M is
// the sum of lengths of matching blocks found by recursively locating the
// longest common substring and recursing on the left/right remainders.
// Thresholds were tuned against that behavior, so this needs to port over
// faithfully — don't swap to Levenshtein without re-tuning.

function longestMatch(a, b, alo, ahi, blo, bhi) {
    // b2j maps each char to its positions in b[blo..bhi]
    const b2j = new Map();
    for (let j = blo; j < bhi; j++) {
        const ch = b[j];
        let arr = b2j.get(ch);
        if (!arr) { arr = []; b2j.set(ch, arr); }
        arr.push(j);
    }
    let besti = alo, bestj = blo, bestsize = 0;
    let j2len = new Map();
    for (let i = alo; i < ahi; i++) {
        const newJ2len = new Map();
        const jList = b2j.get(a[i]);
        if (jList) {
            for (const j of jList) {
                if (j < blo) continue;
                if (j >= bhi) break;
                const k = (j2len.get(j - 1) || 0) + 1;
                newJ2len.set(j, k);
                if (k > bestsize) {
                    besti = i - k + 1;
                    bestj = j - k + 1;
                    bestsize = k;
                }
            }
        }
        j2len = newJ2len;
    }
    return [besti, bestj, bestsize];
}

function matchingBlocksTotal(a, b) {
    // Iterative port of difflib.SequenceMatcher.get_matching_blocks(); we
    // only need the sum of block lengths, not the blocks themselves.
    const stack = [[0, a.length, 0, b.length]];
    let total = 0;
    while (stack.length) {
        const [alo, ahi, blo, bhi] = stack.pop();
        const [i, j, k] = longestMatch(a, b, alo, ahi, blo, bhi);
        if (k > 0) {
            total += k;
            if (alo < i && blo < j) stack.push([alo, i, blo, j]);
            if (i + k < ahi && j + k < bhi) stack.push([i + k, ahi, j + k, bhi]);
        }
    }
    return total;
}

function similar(a, b) {
    if (!a && !b) return 1;
    if (!a || !b) return 0;
    return (2 * matchingBlocksTotal(a, b)) / (a.length + b.length);
}

// ── Union-Find ────────────────────────────────────────────────────────────

class UnionFind {
    constructor() { this.parent = new Map(); }
    find(x) {
        if (!this.parent.has(x)) { this.parent.set(x, x); return x; }
        let r = x;
        while (this.parent.get(r) !== r) r = this.parent.get(r);
        while (this.parent.get(x) !== r) {
            const nxt = this.parent.get(x);
            this.parent.set(x, r);
            x = nxt;
        }
        return r;
    }
    union(a, b) {
        const ra = this.find(a);
        const rb = this.find(b);
        if (ra !== rb) this.parent.set(ra, rb);
    }
}

const nodeEmail    = (e)        => `email:${e}`;
const nodeAddr     = (a)        => `addr:${a}`;
const nodeLastzip  = (last, z)  => `lastzip:${last}|${z}`;
const nodeFullname = (fst, lst) => `fullname:${fst}|${lst}`;

function fuzzyMerge(uf, nodes, prefix, threshold) {
    const rootSet = new Set();
    for (const n of nodes) {
        if (n.startsWith(prefix)) rootSet.add(uf.find(n));
    }
    const roots = [...rootSet].sort();
    let merges = 0;
    for (let i = 0; i < roots.length; i++) {
        const a = roots[i];
        const aStr = a.slice(prefix.length);
        if (!aStr) continue;
        for (let k = i + 1; k < roots.length; k++) {
            const b = roots[k];
            if (uf.find(b) === uf.find(a)) continue;
            const bStr = b.slice(prefix.length);
            if (!bStr) continue;
            if (similar(aStr, bStr) >= threshold) {
                uf.union(a, b);
                merges++;
            }
        }
    }
    return merges;
}

// ── Date parsing ──────────────────────────────────────────────────────────

function parseEcwidDate(s) {
    if (s === null || s === undefined || s === '') return null;
    if (typeof s === 'number') {
        const d = new Date(s * 1000);
        return isNaN(d) ? null : d;
    }
    const str = String(s).trim();
    // ISO-like: "2026-10-15T14:30:00Z" or "2026-10-15 14:30:00 +0000"
    const iso = str.endsWith('Z') ? str : str.replace(' ', 'T');
    const d = new Date(iso);
    if (!isNaN(d)) return d;
    const d2 = new Date(str);
    return isNaN(d2) ? null : d2;
}

function parseCsvDate(s) {
    const str = (s || '').trim();
    if (!str) return null;
    const d = new Date(str);
    return isNaN(d) ? null : d;
}

// ── External spend (QuickBooks birthday invoices etc.) ────────────────────

function loadExternalSpend() {
    if (!fs.existsSync(EXTERNAL_SPEND_CSV)) return {};
    const cutoff = Date.now() - WINDOW_DAYS * 86400 * 1000;
    const text = fs.readFileSync(EXTERNAL_SPEND_CSV, 'utf8').replace(/^﻿/, '');
    const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
    const totals = {};
    let skipped = 0;
    for (const row of parsed.data) {
        const email = normEmail(row.email);
        const amount = parseFloat(row.amount);
        const dt = parseCsvDate(row.date);
        if (!email || !isFinite(amount) || !dt || dt.getTime() < cutoff) { skipped++; continue; }
        totals[email] = (totals[email] || 0) + amount;
    }
    console.log(`  + external spend loaded from ${EXTERNAL_SPEND_CSV}: `
        + `${Object.keys(totals).length} email(s), ${skipped} row(s) skipped`);
    return totals;
}

// ── Step 1: ensure loyalty groups exist ───────────────────────────────────

async function ensureLoyaltyGroups() {
    console.log('[1/4] Ensuring loyalty customer groups exist…');
    const existing = (await apiGet('/customer_groups', { limit: 100 })).items || [];
    const byName = Object.fromEntries(existing.map(g => [g.name, g.id]));
    const out = {};
    for (const [name] of LOYALTY_TIERS) {
        if (byName[name] !== undefined) {
            out[name] = byName[name];
            console.log(`  ✓ exists: ${name} (id=${byName[name]})`);
            continue;
        }
        if (DRY_RUN) {
            out[name] = -1;
            console.log(`  [DRY-RUN] would create: ${name}`);
        } else {
            const created = await apiPost('/customer_groups', { name });
            out[name] = created.id;
            console.log(`  ✓ created: ${name} (id=${created.id})`);
        }
    }
    return out;
}

// ── Step 2: aggregate 12-month spend by HOUSEHOLD ─────────────────────────

async function computeHouseholdTotals() {
    console.log('[2/4] Summing 12-month PAID spend per household (address + name)…');
    const cutoff = Date.now() - WINDOW_DAYS * 86400 * 1000;

    const uf = new UnionFind();
    const perOrder = [];                  // {email, net}
    const latestBilling = new Map();      // email -> billing snapshot (with _dt)
    const seenAddr = new Set();
    const seenLastzip = new Set();
    const seenFullname = new Set();
    let nInWindow = 0;

    for await (const order of paginate('/orders', { paymentStatus: 'PAID' })) {
        const email = normEmail(order.email);
        if (!email) continue;

        const orderDt = parseEcwidDate(order.createDate || order.createTimestamp);
        if (!orderDt || orderDt.getTime() < cutoff) continue;
        nInWindow++;

        const total    = parseFloat(order.total) || 0;
        const refunded = parseFloat(order.refundedAmount) || 0;
        const net      = Math.max(0, total - refunded);

        const bp = order.billingPerson || {};
        const emNode = nodeEmail(email);
        uf.find(emNode); // ensure present

        const addrKey = normAddress(bp.street, bp.city, bp.stateOrProvinceCode, bp.postalCode);
        if (addrKey) {
            const aNode = nodeAddr(addrKey);
            seenAddr.add(aNode);
            uf.union(emNode, aNode);
        }

        let lastNorm  = normLastname(bp.lastName || '');
        let firstNorm = normFirstname(bp.firstName || '');
        // Fall back to splitting `name` when first/last missing.
        if ((!lastNorm || !firstNorm) && bp.name) {
            const toks = tokens(bp.name);
            if (!firstNorm && toks.length) firstNorm = toks[0];
            if (!lastNorm && toks.length > 1) lastNorm = toks[toks.length - 1];
        }

        const zp = zip5(bp.postalCode || '');
        if (lastNorm && zp) {
            const lz = nodeLastzip(lastNorm, zp);
            seenLastzip.add(lz);
            uf.union(emNode, lz);
        }
        if (firstNorm && lastNorm) {
            const fn = nodeFullname(firstNorm, lastNorm);
            seenFullname.add(fn);
            uf.union(emNode, fn);
        }

        perOrder.push({ email, net });

        const prev = latestBilling.get(email);
        if (!prev || !prev._dt || orderDt > prev._dt) {
            latestBilling.set(email, {
                firstName: bp.firstName, lastName: bp.lastName, name: bp.name,
                phone: bp.phone, street: bp.street, city: bp.city,
                stateOrProvinceCode: bp.stateOrProvinceCode, postalCode: bp.postalCode,
                _dt: orderDt,
            });
        }
    }

    // Fuzzy-merge each node type; any merge propagates across the whole
    // household component because all three types share the email nodes.
    const nFuzzyAddr = fuzzyMerge(uf, [...seenAddr],     'addr:',     FUZZY_ADDR_THRESHOLD);
    const nFuzzyLast = fuzzyMerge(uf, [...seenLastzip],  'lastzip:',  FUZZY_NAME_THRESHOLD);
    const nFuzzyFull = fuzzyMerge(uf, [...seenFullname], 'fullname:', FUZZY_NAME_THRESHOLD);

    const totals = new Map();
    const members = new Map();
    const emailToRoot = new Map();

    for (const { email, net } of perOrder) {
        const root = uf.find(nodeEmail(email));
        totals.set(root, (totals.get(root) || 0) + net);
        if (!members.has(root)) members.set(root, new Set());
        members.get(root).add(email);
        emailToRoot.set(email, root);
    }

    // Drop zero-spend households (refunds that cancelled out).
    for (const [r, v] of [...totals.entries()]) {
        if (v <= 0) totals.delete(r);
    }

    const totalMembers = [...members.values()].reduce((a, s) => a + s.size, 0);
    console.log(
        `  ✓ ${nInWindow} PAID orders in window → ${totals.size} household(s) with spend `
        + `(${totalMembers} member email(s); `
        + `fuzzy merges — addr:${nFuzzyAddr} lastzip:${nFuzzyLast} fullname:${nFuzzyFull})`
    );

    return { totals, members, latestBilling, emailToRoot };
}

// ── Step 3: index existing customers ──────────────────────────────────────

async function loadCustomersByEmail() {
    console.log('[3/4] Indexing existing Ecwid customers…');
    const out = new Map();
    for await (const cust of paginate('/customers')) {
        const em = normEmail(cust.email);
        if (em) out.set(em, cust);
    }
    console.log(`  ✓ indexed ${out.size} customers`);
    return out;
}

// ── Step 4: decide + apply tier per household ─────────────────────────────

function tierForSpend(spend) {
    let chosen = null;
    for (const [name, threshold] of LOYALTY_TIERS) {
        if (spend >= threshold) chosen = name;
    }
    return chosen;
}

function tierIndex(name) {
    if (!name) return -1;
    for (let i = 0; i < LOYALTY_TIERS.length; i++) {
        if (LOYALTY_TIERS[i][0] === name) return i;
    }
    return -1;
}

async function applyAssignments(tierIds, householdTotals, householdMembers,
                                customersByEmail, latestBilling) {
    console.log('[4/4] Deciding + applying group assignments per household…');
    const idToName = {};
    for (const [n, gid] of Object.entries(tierIds)) idToName[gid] = n;

    const stats = {};
    const perTier = {};
    const bump = (obj, k) => { obj[k] = (obj[k] || 0) + 1; };
    const qualifyingEmails = new Set();

    const ordered = [...householdTotals.entries()].sort((a, b) => b[1] - a[1]);

    for (const [root, spend] of ordered) {
        const members = householdMembers.get(root);
        if (!members || members.size === 0) continue;
        const emails = [...members].sort();

        const spendTier = tierForSpend(spend);

        // Highest existing tier among household members.
        let bestExisting = null, bestIdx = -1;
        for (const em of emails) {
            const gid = (customersByEmail.get(em) || {}).customerGroupId || 0;
            const n = idToName[gid];
            const idx = tierIndex(n);
            if (n && idx > bestIdx) { bestIdx = idx; bestExisting = n; }
        }

        let earned;
        if (NEVER_DOWNGRADE && !SYNC_LOYALTY && bestExisting
            && tierIndex(bestExisting) > tierIndex(spendTier)) {
            earned = bestExisting;
        } else {
            earned = spendTier;
        }

        const label = emails.length > 1 ? `[${emails.join(', ')}]` : emails[0];
        const trace = `$${spend.toFixed(2)} → ${earned || '(below threshold)'}`;

        if (!earned) {
            bump(stats, 'household_below_threshold');
            continue;
        }

        const earnedId = tierIds[earned];
        for (const em of emails) qualifyingEmails.add(em);
        bump(stats, 'households_assigned');
        if (emails.length > 1) {
            bump(stats, 'households_multi_email');
            console.log(`  ⌂ household ${label} | ${trace}`);
        }

        for (const email of emails) {
            const cust = customersByEmail.get(email);
            const perTrace = `$${spend.toFixed(2)} (household) → ${earned}`;

            if (!cust) {
                if (!CREATE_MISSING_ACCOUNTS) {
                    bump(stats, 'skipped_no_account');
                    console.log(`    ∅ skip no acct: ${email} | ${perTrace}`);
                    continue;
                }
                const bp = latestBilling.get(email) || {};
                const body = { email };
                const fullName = [bp.firstName || '', bp.lastName || '']
                    .filter(Boolean).join(' ').trim() || (bp.name || '');
                const billing = {};
                if (fullName) billing.name = fullName;
                if (bp.phone) billing.phone = bp.phone;
                if (Object.keys(billing).length) body.billingPerson = billing;

                if (DRY_RUN) {
                    bump(stats, 'would_create');
                    bump(perTier, earned);
                    console.log(`    [DRY-RUN] create+assign: ${email} | ${perTrace}`);
                    continue;
                }
                body.customerGroupId = earnedId;
                const created = await apiPost('/customers', body);
                bump(stats, 'created');
                bump(perTier, earned);
                console.log(`    ✓ created: ${email} id=${created.id} | ${perTrace}`);
                continue;
            }

            const currentGroup = cust.customerGroupId || 0;

            if (PROTECTED_GROUP_IDS.has(currentGroup)) {
                bump(stats, 'protected');
                continue;
            }
            if (currentGroup === earnedId) {
                bump(stats, 'already_correct');
                bump(perTier, earned);
                continue;
            }

            const currentName = idToName[currentGroup];
            if (NEVER_DOWNGRADE && !SYNC_LOYALTY
                && tierIndex(currentName) > tierIndex(earned)) {
                bump(stats, 'preserved_higher');
                bump(perTier, currentName || '(other)');
                console.log(`    = preserved higher: ${email} id=${cust.id} `
                    + `(current=${currentName}) | ${perTrace}`);
                continue;
            }

            if (DRY_RUN) {
                bump(stats, 'would_update');
                bump(perTier, earned);
                console.log(`    [DRY-RUN] update: ${email} id=${cust.id} `
                    + `${currentGroup}→${earnedId} | ${perTrace}`);
                continue;
            }
            await apiPut(`/customers/${cust.id}`, { customerGroupId: earnedId });
            bump(stats, 'updated');
            bump(perTier, earned);
            console.log(`    ✓ updated: ${email} id=${cust.id} → ${earned} | ${perTrace}`);
        }
    }

    if (SYNC_LOYALTY) {
        const loyaltyGroupIds = new Set(Object.values(tierIds));
        for (const [em, cust] of customersByEmail.entries()) {
            const gid = cust.customerGroupId || 0;
            if (!loyaltyGroupIds.has(gid)) continue;
            if (qualifyingEmails.has(em)) continue;
            if (PROTECTED_GROUP_IDS.has(gid)) continue;
            if (DRY_RUN) {
                bump(stats, 'would_prune');
                console.log(`  [DRY-RUN] prune: ${em} id=${cust.id} `
                    + `was-in=${idToName[gid]} household no-longer-qualifies`);
                continue;
            }
            await apiPut(`/customers/${cust.id}`, { customerGroupId: 0 });
            bump(stats, 'pruned');
            console.log(`  - pruned: ${em} id=${cust.id} was-in=${idToName[gid]} -> General`);
        }
    }

    return { stats, perTier };
}

// ── main ──────────────────────────────────────────────────────────────────

async function main() {
    if (!TOKEN) {
        console.error('ERROR: ECWID_REST_SECRET not set (looked in ../.env)');
        process.exit(2);
    }

    console.log('='.repeat(72));
    console.log(`Ecwid Loyalty Tier Assignment — store ${STORE_ID}`);
    console.log(`  mode=${MODE}  DRY_RUN=${DRY_RUN}  NEVER_DOWNGRADE=${NEVER_DOWNGRADE}  `
        + `CREATE_MISSING_ACCOUNTS=${CREATE_MISSING_ACCOUNTS}  SYNC_LOYALTY=${SYNC_LOYALTY}`);
    console.log(`  Window: last ${WINDOW_DAYS} days of PAID orders (net of refunds)`);
    console.log(`  Household key: billing address + name `
        + `(fuzzy addr ≥ ${FUZZY_ADDR_THRESHOLD}, name ≥ ${FUZZY_NAME_THRESHOLD})`);
    console.log('  Tiers:');
    for (const [name, threshold] of LOYALTY_TIERS) {
        console.log(`    ${name}: ≥ $${threshold.toLocaleString()}`);
    }
    console.log('='.repeat(72));

    const tierIds = await ensureLoyaltyGroups();
    const { totals: householdTotals, members: householdMembers,
            latestBilling, emailToRoot } = await computeHouseholdTotals();

    // Fold external spend into each email's household (new one-member
    // household when the email has no Ecwid order history).
    const external = loadExternalSpend();
    for (const [em, amt] of Object.entries(external)) {
        let root = emailToRoot.get(em);
        if (!root) {
            root = nodeEmail(em);
            emailToRoot.set(em, root);
            if (!householdMembers.has(root)) householdMembers.set(root, new Set());
            householdMembers.get(root).add(em);
        }
        householdTotals.set(root, (householdTotals.get(root) || 0) + amt);
    }

    const customersByEmail = await loadCustomersByEmail();
    const { stats, perTier } = await applyAssignments(
        tierIds, householdTotals, householdMembers, customersByEmail, latestBilling,
    );

    console.log();
    console.log('='.repeat(72));
    console.log('REPORT');
    console.log('='.repeat(72));
    for (const k of Object.keys(stats).sort()) {
        console.log(`  ${k}: ${stats[k]}`);
    }
    console.log();
    console.log('  Final per-tier count:');
    for (const [name] of LOYALTY_TIERS) {
        console.log(`    ${name}: ${perTier[name] || 0}`);
    }
    console.log();
    if (DRY_RUN) {
        console.log('DRY RUN — no changes made. Re-run with `npm run loyalty-apply` to apply.');
    } else {
        console.log('Applied. Verify in Admin → My Customers → filter by group.');
    }
}

main().catch(err => {
    console.error(err.stack || err.message || err);
    process.exit(1);
});
