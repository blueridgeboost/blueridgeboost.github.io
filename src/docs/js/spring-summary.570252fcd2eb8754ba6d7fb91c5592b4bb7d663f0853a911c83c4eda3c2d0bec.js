(() => {
  // ns-hugo-imp:C:\Users\NoraEvans\Code\blueridgeboost.github.io\src\assets\js\spring-cart.js
  var careLabels = {
    before: "Before care (8\u20139 AM)",
    after: "After care (4\u20135:30 PM)",
    both: "Before + after care (8\u20139 AM and 4\u20135:30 PM)"
  };
  function allowsCare(schedule2, care) {
    return care === "none" || Object.hasOwn(careLabels, care) && (schedule2 === "full" || schedule2 === "am" && care === "before" || schedule2 === "pm" && care === "after");
  }
  var scheduleFor = (partner) => partner ? "Full day with " + partner.title : "Half day";
  function weeklyPrice(week, schedule2, tierKey, care = "none") {
    if (!allowsCare(schedule2, care)) throw Error("Choose extended care that fits your schedule.");
    const fee = care === "none" ? 0 : week.care[care];
    const tier = week.tiers.find((t) => t.key === tierKey);
    const base = schedule2 === "full" ? week.full : week.half;
    const savings = Math.round(base * (tier?.percent || 0) / 100);
    return { base, savings, fee, total: base - savings + fee };
  }

  // <stdin>
  var spring = JSON.parse(document.getElementById("spring-week").textContent);
  var summer = JSON.parse(document.getElementById("summer-cart")?.textContent || '{"weeks":[]}');
  var catalogs = [{ ...spring, label: "Spring Break", careLabels }, ...summer.weeks.map((w) => ({
    ...summer.rates,
    ...w,
    label: "Summer Camps",
    full: Math.round(summer.rates.full * w.days / 5)
  }))];
  var byProduct = /* @__PURE__ */ new Map();
  for (const week of catalogs) for (const session of week.sessions) {
    if (session.id) byProduct.set(session.id, { week, session });
  }
  var dollars = (cents) => "$" + (cents / 100).toFixed(2);
  var text = (el) => el?.textContent.trim() || "";
  var normalize = (value) => value.replace(/\s+/g, " ").trim();
  function readSeat(row) {
    const link = row.querySelector("a.ec-cart-item__title");
    const id = Number(link?.getAttribute("href")?.match(/\/p\/(\d+)/)?.[1]);
    const match = byProduct.get(id);
    if (!match) return;
    const { week, session } = match;
    const options = {};
    for (const option of row.querySelectorAll(".ec-cart-item__option")) {
      const key = text(option.querySelector(".ec-cart-option--key")).replace(/:$/, "").trim();
      if (!["Age group", "Schedule", "Extended care"].includes(key) || Object.hasOwn(options, key)) return;
      options[key] = normalize(text(option.querySelector(".ec-cart-option--value")));
    }
    const age = options["Age group"];
    const count = Number(row.querySelector("select")?.value);
    if (!session.ages.includes(age) || !Number.isSafeInteger(count) || count < 1) return;
    return { week, session, age, count, schedule: options.Schedule, care: options["Extended care"] };
  }
  function booking(side) {
    const rows = [...side.querySelectorAll(".ec-cart__products-inner .ec-cart__item")];
    if (rows.length !== 2) return;
    const seats = rows.map(readSeat);
    const am = seats.find((s) => s?.session.period === "am");
    const pm = seats.find((s) => s?.session.period === "pm");
    if (!am || !pm || am.week !== pm.week || am.age !== pm.age || am.count !== pm.count || am.schedule !== scheduleFor(pm.session) || pm.schedule !== scheduleFor(am.session) || am.care && pm.care) return;
    const { week } = am;
    const { careLabels: careLabels2 } = week;
    const label = am.care || pm.care;
    const care = label ? Object.keys(careLabels2).find((k) => careLabels2[k] === label) : "none";
    if (!care || am.care && care === "after" || pm.care && care !== "after") return;
    const table = side.querySelector(".ec-cart__summary");
    if (!table || table.querySelectorAll("tr").length !== 3) return;
    const discount = text(table.querySelector(".ec-cart-summary__row--discount"));
    if (!discount.includes(week.label) || !discount.includes("Full-day pricing")) return;
    const total = table.querySelector(".ec-cart-summary__total")?.innerText.replace(/[,\s]/g, "");
    const { count, age } = am;
    for (const tier of [null, ...week.tiers]) {
      const price = weeklyPrice(week, "full", tier?.key, care);
      if (dollars(price.total * count) !== total || tier && !discount.includes(tier.label)) continue;
      return {
        dates: week.dates,
        camp: week.label === "Summer Camps" ? "Summer Camp" : "Spring Break Camp",
        careLabel: careLabels2[care],
        age,
        count,
        morning: am.session.title,
        afternoon: pm.session.title,
        care,
        price,
        tier
      };
    }
  }
  function summary(info) {
    const { count, age, morning, afternoon, price, tier } = info;
    const box = document.createElement("section");
    box.className = "brb-booking";
    box.setAttribute("aria-label", info.camp + " registration");
    function line(tag, label, value) {
      const el = document.createElement(tag);
      el.textContent = label;
      if (value !== void 0) {
        const amount = document.createElement("b");
        amount.textContent = value;
        el.append(amount);
      }
      box.append(el);
      return el;
    }
    line("h2", info.camp);
    line("p", info.dates + " \xB7 Ages " + age);
    line("p", count + (count === 1 ? " camper" : " campers") + " \xB7 Full day");
    line("div", "AM", morning);
    line("div", "PM", afternoon);
    line("div", "Full-day tuition", dollars(price.base * count)).className = "brb-tuition";
    if (tier) line("div", tier.label + " savings", "\u2212" + dollars(price.savings * count));
    if (price.fee) {
      const [name, hours] = info.careLabel.split(" (");
      line("div", name, dollars(price.fee * count));
      line("p", hours.slice(0, -1));
    }
    const toggle = line("button", "Show or edit sessions");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    toggle.onclick = () => {
      const open = box.classList.toggle("brb-expanded");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? "Hide session details" : "Show or edit sessions";
    };
    return box;
  }
  function update() {
    const side = document.querySelector(".account-page .ec-cart__sidebar-inner");
    if (!side) return;
    const old = side.querySelector(".brb-booking");
    const info = location.hash === "#!/~/cart" && booking(side);
    if (!info) return old?.remove();
    const key = JSON.stringify(info);
    if (old?.dataset.booking === key) return;
    const box = summary(info);
    box.dataset.booking = key;
    old?.remove();
    side.querySelector(".ec-cart__products").before(box);
  }
  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  }
  var account = document.querySelector(".account-page");
  if (account) {
    new MutationObserver(schedule).observe(account, { childList: true, subtree: true, characterData: true });
    account.addEventListener("change", schedule);
    window.addEventListener("hashchange", schedule);
    update();
  }
})();
