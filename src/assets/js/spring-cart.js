// Each activity has one product. Age and the linked session identify the booking.
// Student details belong on the same post-purchase form as one-day camps.
const group = "Age group";
export const careName = "Extended care";
export const careLabels = {
  before: "Before care (8–9 AM)",
  after: "After care (4–5:30 PM)",
  both: "Before + after care (8–9 AM and 4–5:30 PM)",
};
export function allowsCare(schedule, care) {
  return care === "none" || (Object.hasOwn(careLabels, care) &&
    (schedule === "full" || (schedule === "am" && care === "before") || (schedule === "pm" && care === "after")));
}
export function carePeriod(care) {
  // The full-day bundle is charged once on the morning seat.
  return care === "after" ? "pm" : "am";
}
export function careValue(value) {
  return Array.isArray(value) ? value.join(", ") : value || "";
}
export const scheduleFor = (partner) => partner ? "Full day with " + partner.title : "Half day";

export function productDrafts(week) {
  return week.sessions.map((session) => ({
    name: week.dates + " · " + session.period.toUpperCase() + " · " + session.title,
    sku: session.sku,
    price: week.half / 100,
    enabled: false,
    unlimited: false,
    quantity: session.capacity ?? 0,
    isShippingRequired: false,
    categoryIds: [week.category],
    options: [
      { name: group, type: "SELECT", required: true, choices: session.ages.map((text) => ({ text })) },
      { name: "Schedule", type: "SELECT", required: true,
        choices: [undefined, ...week.sessions.filter(s => s.period !== session.period)]
          .map(partner => ({ text: scheduleFor(partner) })) },
      { name: careName, type: "CHECKBOX", required: false,
        choices: Object.keys(careLabels).filter(k => carePeriod(k) === session.period)
          .map(k => ({text: (week.careLabels ?? careLabels)[k], priceModifier: week.care[k]/100, priceModifierType: "ABSOLUTE"})) },
    ],
  }));
}

export function registrationLines(week, choice) {
  const periods = { full: ["am", "pm"], am: ["am"], pm: ["pm"] }[choice.schedule];
  if (!Array.isArray(periods)) throw Error("Choose a schedule.");
  const care = choice.care ?? "none";
  if (!allowsCare(choice.schedule, care)) throw Error("Choose extended care that fits your schedule.");
  return periods.map((period) => {
    const item = week.sessions.find((s) => s.period === period && s.key === choice[period]);
    if (!item?.ages.includes(choice.age))
      throw Error("Choose an eligible " + period.toUpperCase() + " camp.");
    const partner = choice.schedule === "full"
      ? week.sessions.find(s => s.key === choice[period === "am" ? "pm" : "am"])
      : undefined;
    const options = { [group]: choice.age, Schedule: scheduleFor(partner) };
    if (care !== "none" && carePeriod(care) === period) options[careName] = (week.careLabels ?? careLabels)[care];
    return { id: item.id, quantity: 1, options };
  });
}

export function weeklyPrice(week, schedule, tierKey, care = "none") {
  if (!allowsCare(schedule, care)) throw Error("Choose extended care that fits your schedule.");
  const fee = care === "none" ? 0 : week.care[care];
  const tier = week.tiers.find((t) => t.key === tierKey);
  const base = schedule === "full" ? week.full : week.half;
  const savings = Math.round((base * (tier?.percent || 0)) / 100);
  return { base, savings, fee, total: base - savings + fee };
}

// Each explicit full-day choice links two seats. Never infer a pair from
// matching ages alone, since two siblings can take separate half days.
// Supply the verified household tier and saved pairings at the server boundary.
export function springPromotion(week, { storeId, cart }, verifiedTier, pairs = []) {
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
  const full = weeklyPrice(week, "full", verifiedTier);
  const seats = new Map();
  const products = new Set();
  let cents = 0,
    fullDays = 0;
  for (const item of cart.items) {
    const session = week.sessions.find((s) => s.id === item.productId);
    const count = item.quantity;
    if (
      !session ||
      !Number.isSafeInteger(session.id) ||
      item.sku !== session.sku ||
      !Number.isSafeInteger(count) ||
      count < 1 ||
      item.isCustomerSetPrice ||
      !Array.isArray(item.selectedOptions)
    )
      continue;
    const age = item.selectedOptions.find((o) => o.name === group)?.value;
    if (!session.ages.includes(age)) continue;
    const prior = Math.round((item.discounts?.total ?? 0) * 100);
    if (prior !== 0 && prior !== count * half.savings) continue;
    const price = Math.round(item.price * 100);
    if (price !== week.half && price !== week.half - prior / count) continue;
    const key = session.id + "/" + age;
    seats.set(key, (seats.get(key) || 0) + count);
    // Apply only the amount that the category's loyalty rate hasn't covered.
    const remaining = count * half.savings - prior;
    if (remaining) products.add(session.id);
    cents += remaining;
  }
  for (const { am, pm, age } of pairs) {
    if (
      !week.sessions.some((s) => s.period === "am" && s.id === am && s.ages.includes(age)) ||
      !week.sessions.some((s) => s.period === "pm" && s.id === pm && s.ages.includes(age))
    )
      continue;
    const a = am + "/" + age,
      p = pm + "/" + age;
    if (!seats.get(a) || !seats.get(p)) continue;
    seats.set(a, seats.get(a) - 1);
    seats.set(p, seats.get(p) - 1);
    products.add(am);
    products.add(pm);
    fullDays++;
    cents += 2 * half.total - full.total;
  }
  if (cents <= 0) return none;
  const tier = week.tiers.find((t) => t.key === verifiedTier);
  return {
    discounts: [
      {
        description: [week.promotionName || "Spring Break", fullDays && "Full-day pricing", tier?.label]
          .filter(Boolean)
          .join(" · "),
        type: "ABSOLUTE",
        value: cents / 100,
        appliesToProducts: [...products],
      },
    ],
  };
}

// Commit the registration as a unit. A sold-out second activity must not leave
// an extra morning seat, even when another camper chose the same morning.
export async function addRegistration(cart, week, choice) {
  const lines = registrationLines(week, choice);
  cart.addSeats(lines);
}

// This preview holds the seat groups in memory only. It never contacts Ecwid.
export function previewCart(week) {
  const seats = new Map();
  const pairs = [];
  let fees = 0;
  return {
    addSeats(lines) {
      for (const { id } of lines) {
        const product = week.sessions.find((s) => s.id === id);
        const used = [...seats.values()]
          .filter((s) => s.productId === id)
          .reduce((n, s) => n + s.quantity, 0);
        if (!product || used >= (product.capacity ?? Infinity))
          throw Error("This session is unavailable. Please choose another camp.");
      }
      for (const { id, options } of lines) {
        const care = Object.keys(careLabels).find(k => careLabels[k] === options[careName]);
        if (care) fees += week.care[care];
        const age = options[group],
          key = id + "/" + age;
        const product = week.sessions.find((s) => s.id === id);
        const item = seats.get(key) || {
          productId: id,
          sku: product.sku,
          price: week.half / 100,
          quantity: 0,
          selectedOptions: [{ name: group, value: age }],
        };
        item.quantity++;
        seats.set(key, item);
      }
      if (lines.length === 2) pairs.push({ am: lines[0].id, pm: lines[1].id, age: lines[0].options[group] });
    },
    quote(tier, categoryLoyalty = false) {
      const prior = categoryLoyalty ? weeklyPrice(week, "half", tier).savings : 0;
      const items = Array.from(seats.values(), (item) => ({
        ...item,
        discounts: { total: (prior * item.quantity) / 100 },
      }));
      const { discounts } = springPromotion(week, { storeId: week.store, cart: { items } }, tier, pairs);
      const count = items.reduce((n, s) => n + s.quantity, 0);
      const subtotal = count * week.half + fees;
      const discount = count * prior + Math.round((discounts[0]?.value || 0) * 100);
      return { subtotal, discount, total: subtotal - discount };
    },
  };
}
