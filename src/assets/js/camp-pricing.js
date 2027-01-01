import {weeklyPrice} from "./spring-cart.js";

// Count different calendar weeks, never seats. A paired day is one full-day
// registration, while independent mornings and afternoons share a half-day pool.
export function pricePlan(registrations, tierKey) {
  const dates = {full:new Set(), half:new Set()};
  const pool = choice => choice.schedule === "full" ? "full" : "half";
  for (const {week,choice} of registrations) dates[pool(choice)].add(week.dates);

  let total = 0, loyaltySavings = 0, packageSavings = 0;
  const lines = registrations.map(({week,choice}) => {
    const kind = pool(choice);
    const rate = weeklyPrice(week,choice.schedule,tierKey,choice.care);
    const count = dates[kind].size;
    const pack = week.packages?.findLast(p => count >= p.weeks);
    const tuition = pack ? Math.round(pack[kind] * week.days / 5) : rate.base;
    const packageWins = tuition < rate.base - rate.savings;
    const savings = packageWins ? rate.base - tuition : rate.savings;
    if (packageWins) packageSavings += savings;
    else loyaltySavings += savings;
    const due = rate.base - savings + rate.fee;
    total += due;
    return {...rate, savings, total:due, packageWeeks:packageWins ? pack.weeks : 0, count};
  });
  return {lines,total,loyaltySavings,packageSavings};
}
