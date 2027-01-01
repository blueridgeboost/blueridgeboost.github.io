import {pricePlan} from "../../src/assets/js/camp-pricing.js";
import {scheduleFor} from "../../src/assets/js/spring-cart.js";
import {validateWeek} from "./spring-discount.mjs";
import catalog from "./summer-weeks.json" with {type:"json"};

const {weeks, ...rates} = catalog;
const products = new Map();
for (const entry of weeks) {
  const week = {...rates, ...entry, promotionName:"Summer Camps"};
  for (const session of week.sessions) products.set(session.id, {week, session});
}

// null delegates unrelated carts to the existing promotion handler. For a summer
// order, validate each week independently and reject the whole discount if any
// product, pairing, price or pre-applied adjustment cannot be reconciled.
export function summerDiscount(body) {
  const cart = body?.cart;
  if (!Array.isArray(cart?.items) || !cart.items.some(i => products.has(i?.productId))) return null;
  if (cart.items.length > 60 || String(body.storeId) !== String(rates.store)) return [];
  const groups = new Map(), counts = new Map();
  let prior = 0;
  for (const item of cart.items) {
    const match = products.get(item?.productId);
    if (!match || !Number.isSafeInteger(item.amount) || item.amount < 1) return [];
    const {week,session} = match;
    const count = (counts.get(session.id) || 0) + item.amount;
    if (count > session.capacity) return [];
    counts.set(session.id,count);
    const native = Math.round((item.discounts?.total ?? 0) * 100);
    if (!Number.isSafeInteger(native) || native < 0) return [];
    prior += native;
    if (!groups.has(week)) groups.set(week,[]);
    groups.get(week).push(item);
  }
  for (const amount of [cart.discount,cart.membershipBasedDiscount]) {
    if (amount && Math.round(amount * 100) !== prior) return [];
  }
  const bookings = [];
  let gross = 0, tierKey, fullDay = false;
  for (const [week,items] of groups) {
    // Aggregate native discounts were checked above. The validator also checks
    // the individual line amounts, age, care fee, SKU and reciprocal pairing.
    const isolated = {...cart,items,discount:0,membershipBasedDiscount:0};
    const validated = validateWeek({...body,cart:isolated},week);
    if (!validated) return [];
    tierKey = validated.tier;
    for (const item of validated.items) {
      const {session} = products.get(item.productId);
      const paired = item.selectedOptions.find(o=>o.name==="Schedule").value !== scheduleFor();
      // Ecwid prices each half separately. Count both in gross, but only the
      // morning of a validated pair in tuition. Care stays outside both totals.
      gross += week.half * item.quantity;
      if (paired && session.period === "pm") continue;
      fullDay ||= paired;
      const choice = {schedule:paired ? "full" : session.period};
      for (let i=0; i<item.quantity; i++) bookings.push({week,choice});
    }
  }
  const plan = pricePlan(bookings,tierKey);
  const cents = gross - prior - plan.total;
  if (!Number.isSafeInteger(cents) || cents <= 0) return [];
  const tier = rates.tiers.find(t=>t.key===tierKey);
  const description = ["Summer Camps", fullDay && "Full-day pricing",
    plan.packageSavings && "Multi-week savings", plan.loyaltySavings && tier?.label].filter(Boolean).join(" · ");
  return [{description,type:"ABSOLUTE",value:cents/100,appliesToProducts:[...counts.keys()]}];
}
