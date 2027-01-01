// Only called inside the authenticated Ecwid promotions callback. Keep the
// store, SKU, price and loyalty allowlist independent of the shopper's browser.
import {scheduleFor, springPromotion, weeklyPrice, careLabels, careName, carePeriod, careValue} from "../../src/assets/js/spring-cart.js";
import spring from "./spring-week.json" with { type: "json" };

export function springDiscount(body) {
  const valid = validateWeek(body, spring);
  if (!valid) return [];
  const {tier, items, pairs, testPair} = valid;
  const request = {storeId: spring.store, cart: {...body.cart, items, membershipBasedDiscount: 0}};
  const result = springPromotion(spring, request, tier, pairs).discounts;
  if (testPair) console.log(result.length ? "spring-rate:applied" : "spring-rate:no-pair");
  return result;
}

export function validateWeek(body, week) {
  const labels = week.careLabels ?? careLabels;
  const cart = body?.cart;
  // Emit only fixed reason codes for the two robotics products. No cart data.
  const testPair = Array.isArray(cart?.items) && cart.items.length === 2 &&
    [885390270,885388590].every(id => cart.items.some(i => i?.productId === id));
  const skip = code => {
    if (testPair) console.log("spring-rate:" + code);
    return null;
  };
  if (String(body?.storeId) !== String(week.store) || !Array.isArray(cart?.items) ||
      !cart.items.length || cart.items.length > 60 || cart.discountCoupon || cart.couponDiscount ||
      cart.volumeDiscount || cart.totalAndMembershipBasedDiscount) return skip("adjustment");
  const tier = Number.isSafeInteger(cart.customerId) && cart.customerId > 0
    ? week.tiers.find(t => t.groupId === cart.customerGroupId)?.key : "";
  const half = weeklyPrice(week, "half", tier);
  const items = [], pairs = [];
  const links = new Map();
  let native = 0;
  for (const item of cart.items) {
    const s = week.sessions.find(s => s.id === item?.productId);
    // Ecwid uses amount for seats ordered. The catalog quantity can be the remaining inventory.
    const quantity = item?.amount;
    const opts = item?.selectedOptions;
    if (!s || s.sku !== item.sku) return skip("catalog");
    if (item.isCustomerSetPrice || !Number.isSafeInteger(quantity) ||
        quantity < 1 || quantity > s.capacity) return skip("count");
    if (!Array.isArray(opts)) return skip("options");
    const seat = opts.filter(o => o.name !== careName);
    if (seat.length !== 2 || opts.length > 3 || seat.some(o => Number(o.priceModifier ?? 0) !== 0)) return skip("options");
    const age = opts.find(o => o.name === "Age group")?.value;
    const schedule = opts.find(o => o.name === "Schedule")?.value;
    // Verify the add-on against our catalog, then calculate promotions on tuition only.
    const option = opts.find(o => o.name === careName);
    const prior = Math.round((item.discounts?.total ?? 0) * 100);
    const charged = Math.round(item.price * 100);
    // An unchecked checkbox can still be present. Match the actual catalog
    // surcharge in the authenticated cart, never the display string alone.
    const rates = option ? ["none", ...Object.keys(labels).filter(k =>
      carePeriod(k) === s.period && (k !== "both" || schedule !== scheduleFor()))] : ["none"];
    const care = rates.find(k => {
      const value = week.half + (week.care[k] || 0);
      return charged === value || charged === value - prior / quantity;
    });
    if (!care) return skip("care-rate");
    const fee = week.care[care] || 0;
    if (option) {
      if (option.selections?.length > 1 || option.valuesArray?.length > 1) return skip("multiple-care");
      const selection = option.selections?.[0];
      const label = selection?.selectionTitle || option.valuesArray?.[0] || careValue(option.value);
      const known = Object.keys(labels).find(k => labels[k] === label);
      if (known && known !== care) return skip("care-label");
      const modifier = selection?.selectionModifier ?? option.priceModifier;
      if (modifier && Number(modifier) !== 0 && Math.round(Number(modifier)*100) !== fee) return skip("fee");
    }
    const price = charged - fee;
    if (!s.ages.includes(age) || (prior !== 0 && prior !== quantity * half.savings) ||
        (price !== week.half && price !== week.half - prior / quantity)) return skip("pricing");
    native += prior;
    items.push({...item, price: price / 100, quantity});
    if (schedule === scheduleFor()) continue;
    // Full-day seats must name each other, in the same age group. Half days
    // for siblings never create a pair, even for the same two activities.
    const other = week.sessions.find(p => p.period !== s.period && scheduleFor(p) === schedule);
    if (!other?.ages.includes(age)) return skip("pair");
    const am = s.period === "am" ? s.id : other.id;
    const pm = s.period === "pm" ? s.id : other.id;
    const key = [age, am, pm].join("/");
    const pair = links.get(key) || {am, pm, age, morning: 0, afternoon: 0};
    if (s.period === "am") pair.morning += quantity;
    else pair.afternoon += quantity;
    links.set(key, pair);
  }
  for (const pair of links.values()) {
    if (pair.morning !== pair.afternoon) return skip("unpaired");
    for (let i = 0; i < pair.morning; i++) pairs.push(pair);
  }
  // Native loyalty may already be allocated to the lines. Never stack a
  // second discount when there is an unexplained cart-level adjustment.
  for (const amount of [cart.discount, cart.membershipBasedDiscount]) {
    if (amount && Math.round(amount * 100) !== native) return skip("native");
  }
  return {tier,items,pairs,testPair};
}
