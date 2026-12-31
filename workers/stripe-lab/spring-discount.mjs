// Only called inside the authenticated Ecwid promotions callback. Keep the
// store, SKU, price and loyalty allowlist independent of the shopper's browser.
import {scheduleFor, springPromotion, weeklyPrice} from "../../src/assets/js/spring-cart.js";
import week from "./spring-week.json" with { type: "json" };

export function springDiscount(body) {
  const cart = body?.cart;
  if (String(body?.storeId) !== String(week.store) || !Array.isArray(cart?.items) ||
      !cart.items.length || cart.items.length > 60 || cart.discountCoupon || cart.couponDiscount ||
      cart.volumeDiscount || cart.totalAndMembershipBasedDiscount) return [];
  const tier = Number.isSafeInteger(cart.customerId) && cart.customerId > 0
    ? week.tiers.find(t => t.groupId === cart.customerGroupId)?.key : "";
  const half = weeklyPrice(week, "half", tier);
  const items = [], pairs = [];
  const links = new Map();
  let native = 0;
  for (const item of cart.items) {
    const s = week.sessions.find(s => s.id === item?.productId);
    const quantity = item?.amount ?? item?.quantity;
    const opts = item?.selectedOptions;
    if (!s || s.sku !== item.sku || item.isCustomerSetPrice || !Number.isSafeInteger(quantity) ||
        quantity < 1 || quantity > 100 || (item.quantity != null && item.quantity !== quantity) ||
        !Array.isArray(opts) || opts.length !== 2 || opts.some(o => Number(o.priceModifier ?? 0) !== 0)) return [];
    const age = opts.find(o => o.name === "Age group")?.value;
    const schedule = opts.find(o => o.name === "Schedule")?.value;
    const prior = Math.round((item.discounts?.total ?? 0) * 100);
    const price = Math.round(item.price * 100);
    if (!s.ages.includes(age) || (prior !== 0 && prior !== quantity * half.savings) ||
        (price !== week.half && price !== week.half - prior / quantity)) return [];
    native += prior;
    items.push({...item, quantity});
    if (schedule === scheduleFor()) continue;
    // Full-day seats must name each other, in the same age group. Half days
    // for siblings never create a pair, even for the same two activities.
    const other = week.sessions.find(p => p.period !== s.period && scheduleFor(p) === schedule);
    if (!other?.ages.includes(age)) return [];
    const am = s.period === "am" ? s.id : other.id;
    const pm = s.period === "pm" ? s.id : other.id;
    const key = [age, am, pm].join("/");
    const pair = links.get(key) || {am, pm, age, morning: 0, afternoon: 0};
    if (s.period === "am") pair.morning += quantity;
    else pair.afternoon += quantity;
    links.set(key, pair);
  }
  for (const pair of links.values()) {
    if (pair.morning !== pair.afternoon) return [];
    for (let i = 0; i < pair.morning; i++) pairs.push(pair);
  }
  // Native loyalty may already be allocated to the lines. Never stack a
  // second discount when there is an unexplained cart-level adjustment.
  for (const amount of [cart.discount, cart.membershipBasedDiscount]) {
    if (amount && Math.round(amount * 100) !== native) return [];
  }
  const request = {storeId: week.store, cart: {...cart, items, membershipBasedDiscount: 0}};
  return springPromotion(week, request, tier, pairs).discounts;
}
