// One product per activity, shared by half-day and full-day registrations.
// Both the cart preview and the promotions handler use integer cents.
const camper = "Camper's Name";
const group = "Age group";

export function productDrafts(week) {
  return week.sessions.map((session) => ({
    name: week.dates + " · " + session.period.toUpperCase() + " · " + session.title,
    sku: session.sku,
    price: week.half / 100,
    enabled: false,
    unlimited: false,
    quantity: 0,
    isShippingRequired: false,
    categoryIds: [week.category],
    options: [
      { name: camper, type: "TEXTFIELD", required: true },
      { name: group, type: "SELECT", required: true, choices: session.ages.map((text) => ({ text })) },
    ],
  }));
}

const normalize = (name) => name.trim().replace(/\s+/g, " ").toLowerCase();

export function registrationLines(week, choice) {
  const periods = { full: ["am", "pm"], am: ["am"], pm: ["pm"] }[choice.schedule];
  if (!Array.isArray(periods) || !choice.name.trim()) throw Error("Enter the camper’s name.");
  return periods.map((period) => {
    const item = week.sessions.find((s) => s.period === period && s.key === choice[period]);
    if (!item?.ages.includes(choice.age))
      throw Error("Choose an eligible " + period.toUpperCase() + " camp.");
    return { id: item.id, quantity: 1, options: { [camper]: choice.name.trim(), [group]: choice.age } };
  });
}

export function weeklyPrice(week, schedule, tierKey) {
  const tier = week.tiers.find((t) => t.key === tierKey);
  const base = schedule === "full" ? week.full : week.half;
  const savings = Math.round((base * (tier?.percent || 0)) / 100);
  return { base, savings, total: base - savings };
}

// verifiedTier comes from the account lookup in production, never a cart field.
export function springPromotion(week, { storeId, cart }, verifiedTier) {
  const none = { discounts: [] };
  if (
    storeId !== week.store ||
    !Array.isArray(cart?.items) ||
    cart.couponDiscount > 0 ||
    cart.membershipBasedDiscount > 0 ||
    cart.volumeDiscount > 0 ||
    cart.totalAndMembershipBasedDiscount > 0
  )
    return none;
  const half = weeklyPrice(week, "half", verifiedTier);
  const pairs = new Map();
  for (const item of cart.items) {
    const session = week.sessions.find((s) => s.id === item.productId);
    if (
      !session ||
      !Number.isSafeInteger(session.id) ||
      item.sku !== session.sku ||
      item.quantity !== 1 ||
      item.isCustomerSetPrice ||
      !Array.isArray(item.selectedOptions)
    )
      continue;
    // Ecwid can already have applied the category loyalty rate to each half.
    // Only account for a known tier amount, never stack another promotion.
    const prior = Math.round((item.discounts?.total ?? 0) * 100);
    if (prior !== 0 && prior !== half.savings) continue;
    const price = Math.round(item.price * 100);
    if (price !== week.half && price !== week.half - prior) continue;
    const option = (key) => item.selectedOptions.find((o) => o.name === key)?.value;
    const name = option(camper);
    const age = option(group);
    if (typeof name !== "string" || !normalize(name) || !session.ages.includes(age)) continue;
    const key = JSON.stringify([normalize(name), age]);
    if (!pairs.has(key)) pairs.set(key, { am: [], pm: [], prior: 0 });
    pairs.get(key).prior += prior;
    pairs.get(key)[session.period].push(session.id);
  }
  const products = new Set();
  let cents = 0;
  let fullDays = 0;
  for (const { am, pm, prior } of pairs.values()) {
    if (am.length > 1 || pm.length > 1) continue;
    const full = am.length && pm.length;
    const rate = weeklyPrice(week, full ? "full" : "half", verifiedTier);
    const adjustment = (am.length + pm.length) * week.half - prior - rate.total;
    if (adjustment <= 0) continue;
    if (full) fullDays++;
    cents += adjustment;
    for (const id of [...am, ...pm]) products.add(id);
  }
  if (!cents) return none;
  const tier = week.tiers.find((t) => t.key === verifiedTier);
  return {
    discounts: [
      {
        description: ["Spring Break", fullDays && "Full-day pricing", tier?.label]
          .filter(Boolean)
          .join(" · "),
        type: "ABSOLUTE",
        value: cents / 100,
        appliesToProducts: [...products],
      },
    ],
  };
}

// Ecwid's storefront API adds one item at a time. Do not leave the first half
// in the cart if the second sells out. Never clear an unrelated existing cart.
export async function addRegistration(cart, week, choice) {
  const lines = registrationLines(week, choice);
  const get = () => new Promise((resolve) => cart.get(resolve));
  const existing = await get();
  if (
    existing.items.some(
      (row) =>
        week.sessions.some((s) => s.id === row.product.id) &&
        normalize(row.options?.[camper] || "") === normalize(choice.name),
    )
  ) {
    throw Error("This camper already has a selection for this week. Edit it before adding another.");
  }
  const added = [];
  try {
    for (const line of lines) {
      const ok = await new Promise((resolve) => cart.addProduct({ ...line, callback: resolve }));
      if (!ok) throw Error("This session is unavailable. Please choose another camp.");
      added.push(line);
    }
  } catch (error) {
    for (const line of added.reverse()) {
      const current = await get();
      const index = current.items.findIndex(
        (row) =>
          row.product.id === line.id &&
          row.quantity === 1 &&
          row.options?.[camper] === line.options[camper] &&
          row.options[group] === choice.age,
      );
      if (index < 0 || !(await new Promise((resolve) => cart.removeProduct(index, resolve)))) {
        throw Error("Check your cart for an incomplete registration before continuing.");
      }
    }
    throw error;
  }
}

// Memory only. No Ecwid calls, account data, persistent storage or payment.
export function previewCart(week) {
  const items = [];
  return {
    get(callback) {
      callback({ items });
    },
    addProduct({ id, quantity, options, callback }) {
      const product = week.sessions.find((s) => s.id === id);
      if (!product || items.filter((i) => i.product.id === id).length >= (product.capacity ?? Infinity))
        return callback(false);
      items.push({ product, quantity, options });
      callback(true);
    },
    removeProduct(index, callback) {
      callback(items.splice(index, 1).length === 1);
    },
    quote(tier, categoryLoyalty = false) {
      const prior = categoryLoyalty ? weeklyPrice(week, "half", tier).savings : 0;
      const cart = {
        items: items.map(({ product, options, quantity }) => ({
          productId: product.id,
          sku: product.sku,
          price: week.half / 100,
          quantity,
          discounts: { total: prior / 100 },
          selectedOptions: Object.entries(options).map(([name, value]) => ({ name, value })),
        })),
      };
      const { discounts } = springPromotion(week, { storeId: week.store, cart }, tier);
      const subtotal = cart.items.length * week.half;
      const discount = cart.items.length * prior + Math.round((discounts[0]?.value || 0) * 100);
      return { subtotal, discount, total: subtotal - discount };
    },
  };
}
