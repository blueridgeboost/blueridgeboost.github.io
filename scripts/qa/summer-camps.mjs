// Run against the local Hugo preview. All cart operations use an in-memory stand-in.
import assert from "node:assert/strict";
import {summerWeek, bands, registrations, validate} from "../../src/assets/js/summer-week.js";
import {careLabels, registrationLines, weeklyPrice} from "../../src/assets/js/spring-cart.js";
import {prepareCampCart} from "../../src/assets/js/spring-checkout.js";

const html = await (await fetch("http://localhost:1313/summer-camps/")).text();
const json = html.match(/<script[^>]*id=["']?summer-data["']?[^>]*>([\s\S]*?)<\/script>/);
assert.ok(json, "Hugo should render summer data");
const {weeks:data, rates, images} = JSON.parse(json[1]);
assert.deepEqual(rates.careLabels, careLabels, "Summer care options must match Spring Break checkout");
assert.equal(data.length, 10);
const weeks = data.map((week, i) => summerWeek(week, i, rates));
const sessions = weeks.flatMap(w => w.sessions);
assert.equal(sessions.length, 52);
for (const {id, title} of sessions) {
  assert.ok(images[id]?.cover.endsWith("/" + id + ".webp"), "Missing summer cover for " + title);
  assert.ok(images[id].preview.includes("/" + id + "_"), "Mismatched preview for " + title);
}
assert.equal(weeks.flatMap(w => w.sessions.flatMap(s => s.groups.flatMap(g => g.days))).length, 500);
const test = structuredClone(weeks);
let id = 0, count = 0;
const saved = [];
for (const w of test) {
  const short = [0,5].includes(w.index);
  assert.equal(w.days, short ? 4 : 5);
  for (const s of w.sessions) {
    s.id = ++id;
    assert.equal(s.groups.length, 2);
    for (const g of s.groups) {
      assert.equal(g.days.length,w.days);
      assert.ok(g.intro && g.project && g.days.every(Boolean));
    }
  }
  for (const a of w.sessions.filter(s => s.period === "am")) {
    for (const p of w.sessions.filter(s => s.period === "pm")) {
      for (const schedule of ["am","pm","full"]) {
        for (const age of bands) {
          for (const [care, fee] of Object.entries({none:0, before:4900, after:9900, both:12900})) {
            const c = {week:w.index, am:a.key, pm:p.key, schedule, age, care};
            const blocked = (schedule === "am" && ["after","both"].includes(care)) ||
              (schedule === "pm" && ["before","both"].includes(care)) ||
              (age === "6–7" && ((schedule !== "pm" && a.topic === "Roblox") || (schedule !== "am" && p.topic === "Roblox")));
            assert.equal(!!validate(w,c),blocked);
            if (blocked) continue;
            const lines = registrationLines(w,c);
            assert.equal(lines.length, schedule === "full" ? 2 : 1);
            const extras = lines.map(l => l.options["Extended care"]).filter(Boolean);
            assert.deepEqual(extras, fee ? [rates.careLabels[care]] : []);
            if (care === "both") assert.match(extras[0],/8–9 AM and 4–5:30 PM/);
            for (const tier of [{key:"",percent:0},...rates.tiers]) {
              const base = schedule === "full" ? (short ? 39999 : 49999) : (short ? 29999 : 37499);
              assert.equal(weeklyPrice(w,schedule,tier.key,care).total, base - Math.round(base*tier.percent/100) + fee);
              count++;
            }
          }
        }
      }
    }
  }
  saved.push({week:w.index, age:"8–9", schedule:"full", care:"both", am:w.sessions[0].key, pm:w.sessions[3].key});
}
const missing = structuredClone(test);
missing[0].sessions[0].id = null;
assert.throws(() => registrations(missing, saved),/available/);
if (weeks.some(w => w.sessions.some(s => !s.id))) assert.doesNotMatch(html,/id=["']?su-checkout/);
saved.push({...saved[0]});
const items = [];
const api = {
  get:done => done({items, total:items.length === 20 ? (50900*3 + 60400*8)/100 : 0}),
  addProduct:({id, quantity, options, callback}) => {
    items.push({product:{id},quantity,options});
    callback(true);
  },
  removeProduct:() => assert.fail("Unexpected rollback")
};
for (let attempt=0; attempt<2; attempt++) await prepareCampCart(api, registrations(test,saved), "");
assert.equal(items.length,20);
assert.equal(items.reduce((n, l) => n+l.quantity,0),22);
console.log(count, "summer pricing checks passed. Verified age, care, day count, mixed weeks, sibling, retry and missing product protection.");
