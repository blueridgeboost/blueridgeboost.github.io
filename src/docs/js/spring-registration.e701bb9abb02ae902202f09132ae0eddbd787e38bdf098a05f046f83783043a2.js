(() => {
  // ns-hugo-imp:C:\Users\NoraEvans\Code\blueridgeboost.github.io\src\assets\js\spring-cart.js
  var group = "Age group";
  var careName = "Extended care";
  var careLabels = {
    before: "Before care (8\u20139 AM)",
    after: "After care (4\u20135:30 PM)",
    both: "Before + after care (8\u20139 AM and 4\u20135:30 PM)"
  };
  function allowsCare(schedule, care) {
    return care === "none" || Object.hasOwn(careLabels, care) && (schedule === "full" || schedule === "am" && care === "before" || schedule === "pm" && care === "after");
  }
  function carePeriod(care) {
    return care === "after" ? "pm" : "am";
  }
  function careValue(value) {
    return Array.isArray(value) ? value.join(", ") : value || "";
  }
  var scheduleFor = (partner) => partner ? "Full day with " + partner.title : "Half day";
  function registrationLines(week2, choice) {
    const periods = { full: ["am", "pm"], am: ["am"], pm: ["pm"] }[choice.schedule];
    if (!Array.isArray(periods)) throw Error("Choose a schedule.");
    const care = choice.care ?? "none";
    if (!allowsCare(choice.schedule, care)) throw Error("Choose extended care that fits your schedule.");
    return periods.map((period) => {
      const item = week2.sessions.find((s) => s.period === period && s.key === choice[period]);
      if (!item?.ages.includes(choice.age))
        throw Error("Choose an eligible " + period.toUpperCase() + " camp.");
      const partner = choice.schedule === "full" ? week2.sessions.find((s) => s.key === choice[period === "am" ? "pm" : "am"]) : void 0;
      const options = { [group]: choice.age, Schedule: scheduleFor(partner) };
      if (care !== "none" && carePeriod(care) === period) options[careName] = (week2.careLabels ?? careLabels)[care];
      return { id: item.id, quantity: 1, options };
    });
  }
  function weeklyPrice(week2, schedule, tierKey2, care = "none") {
    if (!allowsCare(schedule, care)) throw Error("Choose extended care that fits your schedule.");
    const fee = care === "none" ? 0 : week2.care[care];
    const tier = week2.tiers.find((t) => t.key === tierKey2);
    const base = schedule === "full" ? week2.full : week2.half;
    const savings2 = Math.round(base * (tier?.percent || 0) / 100);
    return { base, savings: savings2, fee, total: base - savings2 + fee };
  }
  function springPromotion(week2, { storeId, cart }, verifiedTier, pairs2 = []) {
    const none = { discounts: [] };
    if (storeId !== week2.store || !Array.isArray(cart?.items) || cart.couponDiscount > 0 || cart.membershipBasedDiscount > 0 || cart.volumeDiscount > 0 || cart.totalAndMembershipBasedDiscount > 0)
      return none;
    const half = weeklyPrice(week2, "half", verifiedTier);
    const full = weeklyPrice(week2, "full", verifiedTier);
    const seats = /* @__PURE__ */ new Map();
    const products = /* @__PURE__ */ new Set();
    let cents = 0, fullDays = 0;
    for (const item of cart.items) {
      const session2 = week2.sessions.find((s) => s.id === item.productId);
      const count = item.quantity;
      if (!session2 || !Number.isSafeInteger(session2.id) || item.sku !== session2.sku || !Number.isSafeInteger(count) || count < 1 || item.isCustomerSetPrice || !Array.isArray(item.selectedOptions))
        continue;
      const age = item.selectedOptions.find((o) => o.name === group)?.value;
      if (!session2.ages.includes(age)) continue;
      const prior = Math.round((item.discounts?.total ?? 0) * 100);
      if (prior !== 0 && prior !== count * half.savings) continue;
      const price = Math.round(item.price * 100);
      if (price !== week2.half && price !== week2.half - prior / count) continue;
      const key2 = session2.id + "/" + age;
      seats.set(key2, (seats.get(key2) || 0) + count);
      const remaining = count * half.savings - prior;
      if (remaining) products.add(session2.id);
      cents += remaining;
    }
    for (const { am, pm, age } of pairs2) {
      if (!week2.sessions.some((s) => s.period === "am" && s.id === am && s.ages.includes(age)) || !week2.sessions.some((s) => s.period === "pm" && s.id === pm && s.ages.includes(age)))
        continue;
      const a = am + "/" + age, p = pm + "/" + age;
      if (!seats.get(a) || !seats.get(p)) continue;
      seats.set(a, seats.get(a) - 1);
      seats.set(p, seats.get(p) - 1);
      products.add(am);
      products.add(pm);
      fullDays++;
      cents += 2 * half.total - full.total;
    }
    if (cents <= 0) return none;
    const tier = week2.tiers.find((t) => t.key === verifiedTier);
    return {
      discounts: [
        {
          description: [week2.promotionName || "Spring Break", fullDays && "Full-day pricing", tier?.label].filter(Boolean).join(" \xB7 "),
          type: "ABSOLUTE",
          value: cents / 100,
          appliesToProducts: [...products]
        }
      ]
    };
  }
  async function addRegistration(cart, week2, choice) {
    const lines = registrationLines(week2, choice);
    cart.addSeats(lines);
  }
  function previewCart(week2) {
    const seats = /* @__PURE__ */ new Map();
    const pairs2 = [];
    let fees = 0;
    return {
      addSeats(lines) {
        for (const { id } of lines) {
          const product = week2.sessions.find((s) => s.id === id);
          const used = [...seats.values()].filter((s) => s.productId === id).reduce((n, s) => n + s.quantity, 0);
          if (!product || used >= (product.capacity ?? Infinity))
            throw Error("This session is unavailable. Please choose another camp.");
        }
        for (const { id, options } of lines) {
          const care = Object.keys(careLabels).find((k) => careLabels[k] === options[careName]);
          if (care) fees += week2.care[care];
          const age = options[group], key2 = id + "/" + age;
          const product = week2.sessions.find((s) => s.id === id);
          const item = seats.get(key2) || {
            productId: id,
            sku: product.sku,
            price: week2.half / 100,
            quantity: 0,
            selectedOptions: [{ name: group, value: age }]
          };
          item.quantity++;
          seats.set(key2, item);
        }
        if (lines.length === 2) pairs2.push({ am: lines[0].id, pm: lines[1].id, age: lines[0].options[group] });
      },
      quote(tier, categoryLoyalty = false) {
        const prior = categoryLoyalty ? weeklyPrice(week2, "half", tier).savings : 0;
        const items = Array.from(seats.values(), (item) => ({
          ...item,
          discounts: { total: prior * item.quantity / 100 }
        }));
        const { discounts } = springPromotion(week2, { storeId: week2.store, cart: { items } }, tier, pairs2);
        const count = items.reduce((n, s) => n + s.quantity, 0);
        const subtotal = count * week2.half + fees;
        const discount = count * prior + Math.round((discounts[0]?.value || 0) * 100);
        return { subtotal, discount, total: subtotal - discount };
      }
    };
  }

  // ns-hugo-imp:C:\Users\NoraEvans\Code\blueridgeboost.github.io\src\assets\js\camp-pricing.js
  function pricePlan(registrations, tierKey2) {
    const dates = { full: /* @__PURE__ */ new Set(), half: /* @__PURE__ */ new Set() };
    const pool = (choice) => choice.schedule === "full" ? "full" : "half";
    for (const { week: week2, choice } of registrations) dates[pool(choice)].add(week2.dates);
    let total = 0, loyaltySavings = 0, packageSavings = 0;
    const lines = registrations.map(({ week: week2, choice }) => {
      const kind = pool(choice);
      const rate = weeklyPrice(week2, choice.schedule, tierKey2, choice.care);
      const count = dates[kind].size;
      const pack = week2.packages?.findLast((p) => count >= p.weeks);
      const tuition = pack ? Math.round(pack[kind] * week2.days / 5) : rate.base;
      const packageWins = tuition < rate.base - rate.savings;
      const savings2 = packageWins ? rate.base - tuition : rate.savings;
      if (packageWins) packageSavings += savings2;
      else loyaltySavings += savings2;
      const due = rate.base - savings2 + rate.fee;
      total += due;
      return { ...rate, savings: savings2, total: due, packageWeeks: packageWins ? pack.weeks : 0, count };
    });
    return { lines, total, loyaltySavings, packageSavings };
  }

  // ns-hugo-imp:C:\Users\NoraEvans\Code\blueridgeboost.github.io\src\assets\js\spring-checkout.js
  function operation(run) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("The store took too long to respond. Check your cart before trying again.")), 12e3);
      run((value) => {
        clearTimeout(timer);
        resolve(value);
      });
    });
  }
  function key(id, options) {
    return JSON.stringify([id, options?.["Age group"], options?.Schedule, careValue(options?.[careName])]);
  }
  function matches(cart, lines) {
    if (!Array.isArray(cart?.items) || cart.items.length !== lines.length) return false;
    const expected = new Map(lines.map((l) => [key(l.id, l.options), l.quantity]));
    for (const { product, options, quantity } of cart.items) {
      const k = key(product?.id, options);
      if (expected.get(k) !== quantity || !expected.delete(k)) return false;
    }
    return !expected.size;
  }
  async function prepareCart(api, week2, choices, tier) {
    return prepareCampCart(api, choices.map((choice) => ({ week: week2, choice })), tier);
  }
  async function prepareCampCart(api, registrations, tier) {
    if (!api?.get || !api.addProduct || !api.removeProduct || !registrations.length)
      throw Error("The store is not ready. Please try again in a moment.");
    const get = () => operation((done) => api.get(done));
    const lines = /* @__PURE__ */ new Map();
    const { total: due } = pricePlan(registrations, tier);
    for (const { week: week2, choice } of registrations) {
      for (const line of registrationLines(week2, choice)) {
        const k = key(line.id, line.options);
        if (lines.has(k)) lines.get(k).quantity++;
        else lines.set(k, line);
      }
    }
    const wanted = [...lines.values()];
    const priced = (cart) => matches(cart, wanted) && Number.isFinite(cart.total) && Math.round(cart.total * 100) === due;
    const initial = await get();
    if (priced(initial)) return;
    if (!matches(initial, []))
      throw Error("Your cart already has items. Please review them before starting a separate camp order.");
    const added = [];
    try {
      for (const line of wanted) {
        const ok = await operation((callback) => api.addProduct({ ...line, callback }));
        if (!ok) throw Error("We couldn\u2019t add this schedule. Check availability or choose another camp.");
        added.push(line);
      }
      for (let attempt = 0; attempt < 6; attempt++) {
        if (attempt) await new Promise((done) => setTimeout(done, 400));
        if (priced(await get())) return;
      }
      throw Error("The cart didn\u2019t match your plan or price. Please contact us before paying.");
    } catch (error) {
      while (added.length) {
        const current = await get();
        if (!matches(current, added)) break;
        if (!await operation((done) => api.removeProduct(0, done))) break;
        const removed = current.items[0];
        added.splice(added.findIndex((l) => key(l.id, l.options) === key(removed.product.id, removed.options)), 1);
      }
      if (added.length) throw Error("Your cart changed. Check for incomplete camp selections before paying.");
      throw error;
    }
  }

  // <stdin>
  var byId = (id) => document.getElementById(id);
  var form = byId("camp-store");
  var week = JSON.parse(byId("spring-week").textContent);
  var tierKey = "";
  var review = form.querySelector("dialog");
  var money = (cents) => "$" + (cents / 100).toFixed(2);
  var selected = (key2) => form.elements.namedItem(key2).value;
  var session = (key2) => week.sessions.find((s) => s.key === key2);
  var schedules = { full: "Full day", am: "Morning only", pm: "Afternoon only" };
  var pairs = [...form.querySelectorAll("[data-am]")];
  var eligible = (s, age) => !age || s.ages.includes(age);
  var saved = [];
  var choiceKeys = ["schedule", "age", "am", "pm", "care"];
  var editing = 0;
  function savings(labelId, valueId, amount) {
    const label = byId(labelId);
    label.parentElement.hidden = !amount;
    const level = week.tiers.find((t) => t.key === tierKey);
    label.textContent = level ? level.label + " \xB7 " + level.percent + "% off" : "";
    byId(valueId).textContent = "\u2212" + money(amount);
  }
  function refresh() {
    const schedule = selected("schedule");
    const age = selected("age");
    for (const input of form.querySelectorAll("[name=care]")) {
      input.parentElement.hidden = input.disabled = !allowsCare(schedule, input.value);
    }
    if (!allowsCare(schedule, selected("care"))) form.elements.namedItem("care").value = "none";
    byId("sb-error").textContent = "";
    form.querySelector(".sb-pairs").hidden = schedule !== "full";
    for (const s of week.sessions) {
      const card = byId(s.key);
      const input = byId("pick-" + s.key);
      card.hidden = !eligible(s, age);
      if (card.hidden) input.checked = false;
      input.disabled = card.hidden || schedule !== "full" && schedule !== s.period;
      card.querySelectorAll("[data-ages]").forEach((el) => el.hidden = !!age && el.dataset.ages !== age);
      card.querySelector(".spring-ages").textContent = "Ages " + (age || s.ages.join(" and "));
    }
    for (const period of ["am", "pm"]) {
      const output = byId("sb-" + period);
      const visible = schedule === "full" || schedule === period;
      output.parentElement.hidden = byId(period).hidden = !visible;
      output.textContent = session(selected(period))?.title || "Choose a camp";
    }
    for (const button of pairs) {
      const { am, pm } = button.dataset;
      button.hidden = !eligible(session(am), age) || !eligible(session(pm), age);
      button.setAttribute("aria-pressed", selected("am") === am && selected("pm") === pm);
    }
    form.querySelector(".sb-jump").hidden = !age || !selected("am") || !selected("pm");
    byId("sb-format").textContent = schedules[schedule] + (age ? " \xB7 Ages " + age : "");
    const care = selected("care");
    const rate = weeklyPrice(week, schedule, tierKey, care);
    byId("sb-base").textContent = money(rate.base);
    byId("sb-base").parentElement.hidden = !rate.savings && !rate.fee;
    byId("sb-care-price").parentElement.hidden = !rate.fee;
    byId("sb-care-label").textContent = careLabels[care]?.split(" (")[0] || "";
    byId("sb-care-price").textContent = money(rate.fee);
    savings("sb-tier-name", "sb-off", rate.savings);
    byId("sb-total").textContent = money(rate.total);
    for (const input of form.querySelectorAll("[name=schedule]")) {
      input.parentElement.querySelector("b").textContent = money(weeklyPrice(week, input.value, tierKey).total);
    }
    const extra = weeklyPrice(week, "full", tierKey).total - weeklyPrice(week, "am", tierKey).total;
    byId("sb-upgrade").textContent = money(extra / 5).replace(/\.00$/, "");
    form.querySelector(".sb-schedule legend span").textContent = (week.tiers.find((t) => t.key === tierKey)?.label || "Standard") + " \xB7 Per camper, per week";
    byId("sb-return").hidden = saved.length === 0;
  }
  for (const button of pairs) {
    button.addEventListener("click", () => {
      for (const period of ["am", "pm"]) byId("pick-" + button.dataset[period]).checked = true;
      refresh();
    });
  }
  form.addEventListener("change", refresh);
  function loadLastChoice(choice = saved[editing]) {
    for (const key2 of choiceKeys) {
      for (const radio of form.querySelectorAll("[name=" + key2 + "]")) {
        radio.checked = radio.value === (choice?.[key2] || (key2 === "schedule" ? "full" : key2 === "care" ? "none" : ""));
      }
    }
    refresh();
  }
  function edit(index) {
    review.close();
    editing = index;
    loadLastChoice();
    form.querySelector("[name=schedule]:checked").focus({ preventScroll: true });
    form.scrollIntoView({ block: "start" });
  }
  function append(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  async function showReview(choices) {
    const cart = previewCart(week);
    for (const choice of choices) await addRegistration(cart, week, choice);
    const bill = cart.quote(tierKey, true);
    const list = byId("sb-registrations");
    list.replaceChildren();
    let base = 0;
    let fees = 0;
    let total = 0;
    choices.forEach((choice, i) => {
      const rate = weeklyPrice(week, choice.schedule, tierKey, choice.care);
      fees += rate.fee;
      base += rate.base;
      total += rate.total;
      const row = append(list, "section", "");
      append(row, "h3", "Camper " + (i + 1) + " \xB7 Ages " + choice.age);
      append(row, "strong", schedules[choice.schedule] + " \xB7 " + money(rate.total));
      if (choice.am) append(row, "p", "9 AM \u2013 noon \xB7 " + session(choice.am).title);
      if (choice.schedule === "full") append(row, "p", "Noon \u2013 1 PM \xB7 Supervised lunch");
      if (choice.pm) append(row, "p", "1 \u2013 4 PM \xB7 " + session(choice.pm).title);
      append(row, "p", rate.fee ? careLabels[choice.care] + " \xB7 " + money(rate.fee) : "No extended care");
      if (choices.length > 1) {
        const change = append(row, "button", "Edit");
        change.type = "button";
        change.onclick = () => edit(i);
        const remove = append(row, "button", "Remove");
        remove.type = "button";
        remove.onclick = () => {
          const remaining = saved.filter((_, index) => index !== i);
          editing = 0;
          showReview(remaining).then(() => loadLastChoice());
        };
      }
    });
    if (total !== bill.total) throw Error("The weekly price changed. Please check your selections.");
    saved.splice(0, saved.length, ...choices);
    byId("sb-subtotal").textContent = money(base);
    savings("sb-review-tier", "sb-savings", base + fees - total);
    byId("sb-review-care").parentElement.hidden = !fees;
    byId("sb-review-care").textContent = money(fees);
    byId("sb-bill-total").textContent = money(bill.total);
    byId("sb-return").hidden = false;
    if (!review.open) review.showModal();
    review.scrollTop = 0;
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (review.open) return;
    const choice = { age: selected("age"), schedule: selected("schedule"), care: selected("care") };
    for (const period of ["am", "pm"]) {
      if (choice.schedule === "full" || choice.schedule === period) choice[period] = selected(period);
    }
    const next = [...saved];
    next[editing] = choice;
    try {
      await showReview(next);
    } catch (error) {
      byId("sb-error").textContent = error.message;
    }
  });
  form.querySelector(".sb-close").onclick = () => review.close();
  form.querySelector(".sb-edit").onclick = () => edit(editing);
  byId("sb-another").onclick = () => edit(saved.length);
  document.addEventListener("brb:before-signin", ({ detail }) => {
    detail.spring = {
      dates: week.dates,
      saved,
      editing,
      current: Object.fromEntries(choiceKeys.map((key2) => [key2, selected(key2)]))
    };
  });
  document.addEventListener("brb:after-signin", ({ detail }) => {
    const draft = detail?.spring;
    if (draft?.dates !== week.dates || !Array.isArray(draft.saved) || !Number.isInteger(draft.editing) || draft.editing < 0 || draft.editing > draft.saved.length)
      return;
    try {
      for (const choice of draft.saved) registrationLines(week, choice);
    } catch {
      return;
    }
    saved.push(...draft.saved);
    editing = draft.editing;
    loadLastChoice(draft.current);
  });
  var signIn = form.querySelector(".sb-signin");
  var signOut = byId("sb-signout");
  var accountTitle = byId("sb-account-title");
  var accountNote = byId("sb-account-note");
  var guestTitle = accountTitle.textContent;
  var guestNote = accountNote.textContent;
  signOut.addEventListener("click", () => {
    const customer = window.Ecwid?.Customer;
    if (!customer?.signOut) {
      location.assign("/account/#!/~/account");
      return;
    }
    signOut.disabled = true;
    customer.signOut((success) => {
      signOut.disabled = false;
      if (!success) accountNote.textContent = "We couldn\u2019t sign you out. Please try again.";
    });
  });
  document.addEventListener("brb:pricing", ({ detail: { signedIn, groupId } }) => {
    const tier = signedIn && groupId ? week.tiers.find((t) => t.groupId === groupId) : null;
    signIn.hidden = signedIn;
    signOut.hidden = !signedIn;
    byId("sb-account-info").hidden = !signedIn || !!tier;
    if (tier) {
      accountTitle.textContent = "Signed in \xB7 " + tier.label;
      accountNote.textContent = "Your " + tier.percent + "% discount is included in all half-day and full-day prices.";
    } else {
      accountTitle.textContent = signedIn ? "Signed in \xB7 Standard pricing" : guestTitle;
      accountNote.textContent = signedIn ? "No camp discount applies to this account." : guestNote;
    }
    const next = tier?.key || "";
    if (next === tierKey) return;
    tierKey = next;
    refresh();
    if (review.open) showReview([...saved]);
  });
  byId("sb-return").onclick = () => showReview([...saved]);
  refresh();
  var checkout = byId("sb-checkout");
  if (checkout) {
    const message = byId("sb-cart-message");
    const link = byId("sb-cart-link");
    let pending = false;
    review.addEventListener("cancel", (event) => {
      if (pending) event.preventDefault();
    });
    review.addEventListener("close", () => {
      message.textContent = "";
      link.hidden = true;
    });
    checkout.addEventListener("click", async () => {
      if (pending || !saved.length) return;
      pending = true;
      const buttons = [...review.querySelectorAll("button")];
      buttons.forEach((button) => button.disabled = true);
      message.textContent = "Checking availability and pricing\u2026";
      link.hidden = true;
      const tier = tierKey;
      try {
        await prepareCart(window.Ecwid?.Cart, week, saved, tier);
        if (tier !== tierKey) throw Error("Your sign-in changed. Check your cart total before paying.");
        await window.brbWaitForCartTags?.();
        location.assign(link.href);
      } catch (error) {
        message.textContent = error.message;
        link.hidden = false;
      } finally {
        pending = false;
        buttons.forEach((button) => button.disabled = false);
      }
    });
  }
})();
