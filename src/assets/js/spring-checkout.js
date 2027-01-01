import {pricePlan} from "./camp-pricing.js";
import { registrationLines, careName, careValue } from "./spring-cart.js";

function operation(run) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("The store took too long to respond. Check your cart before trying again.")), 12000);
    run((value) => { clearTimeout(timer); resolve(value); });
  });
}

function key(id, options) {
  return JSON.stringify([id, options?.["Age group"], options?.Schedule, careValue(options?.[careName])]);
}

// Ecwid merges identical seats. Compare the entire cart before removing a
// failed batch so a different tab's changes are never cleared wholesale.
function matches(cart, lines) {
  if (!Array.isArray(cart?.items) || cart.items.length !== lines.length) return false;
  const expected = new Map(lines.map(l => [key(l.id, l.options), l.quantity]));
  for (const {product, options, quantity} of cart.items) {
    const k = key(product?.id, options);
    if (expected.get(k) !== quantity || !expected.delete(k)) return false;
  }
  return !expected.size;
}

export async function prepareCart(api, week, choices, tier) {
  return prepareCampCart(api, choices.map(choice => ({week, choice})), tier);
}

export async function prepareCampCart(api, registrations, tier) {
  if (!api?.get || !api.addProduct || !api.removeProduct || !registrations.length)
    throw Error("The store is not ready. Please try again in a moment.");
  const get = () => operation(done => api.get(done));
  const lines = new Map();
  const {total:due} = pricePlan(registrations, tier);
  for (const {week, choice} of registrations) {
    for (const line of registrationLines(week, choice)) {
      const k = key(line.id, line.options);
      if (lines.has(k)) lines.get(k).quantity++;
      else lines.set(k, line);
    }
  }
  const wanted = [...lines.values()];
  const priced = cart => matches(cart, wanted) && Number.isFinite(cart.total) && Math.round(cart.total * 100) === due;
  const initial = await get();
  if (priced(initial)) return;
  if (!matches(initial, []))
    throw Error("Your cart already has items. Please review them before starting a separate camp order.");

  const added = [];
  try {
    for (const line of wanted) {
      const ok = await operation(callback => api.addProduct({...line, callback}));
      if (!ok) throw Error("We couldn’t add this schedule. Check availability or choose another camp.");
      added.push(line);
    }
    // Wait for Ecwid to finish applying server-side discounts.
    for (let attempt = 0; attempt < 6; attempt++) {
      if (attempt) await new Promise(done => setTimeout(done, 400));
      if (priced(await get())) return;
    }
    throw Error("The cart didn’t match your plan or price. Please contact us before paying.");
  } catch (error) {
    while (added.length) {
      const current = await get();
      if (!matches(current, added)) break;
      if (!await operation(done => api.removeProduct(0, done))) break;
      const removed = current.items[0];
      added.splice(added.findIndex(l => key(l.id, l.options) === key(removed.product.id, removed.options)), 1);
    }
    if (added.length) throw Error("Your cart changed. Check for incomplete camp selections before paying.");
    throw error;
  }
}
