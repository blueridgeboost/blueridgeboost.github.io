import { careLabels, scheduleFor, weeklyPrice } from "./spring-cart.js";

const spring = JSON.parse(document.getElementById("spring-week").textContent);
const summer = JSON.parse(document.getElementById("summer-cart")?.textContent || '{"weeks":[]}');
const catalogs = [{...spring, label:"Spring Break", careLabels}, ...summer.weeks.map(w => ({
  ...summer.rates, ...w, label:"Summer Camps", full:Math.round(summer.rates.full * w.days / 5)
}))];
const byProduct = new Map();
for (const week of catalogs) for (const session of week.sessions) {
  if (session.id) byProduct.set(session.id, {week,session});
}
const dollars = cents => "$" + (cents / 100).toFixed(2);
const text = el => el?.textContent.trim() || "";
const normalize = value => value.replace(/\s+/g, " ").trim();

// Use the actual cart, including after sign-in or a quantity change. Only
// condense an unambiguous pair. Leave mixed orders and extra charges intact.
function readSeat(row) {
  const link = row.querySelector("a.ec-cart-item__title");
  const id = Number(link?.getAttribute("href")?.match(/\/p\/(\d+)/)?.[1]);
  const match = byProduct.get(id);
  if (!match) return;
  const {week,session} = match;
  const options = {};
  for (const option of row.querySelectorAll(".ec-cart-item__option")) {
    const key = text(option.querySelector(".ec-cart-option--key")).replace(/:$/, "").trim();
    if (!["Age group", "Schedule", "Extended care"].includes(key) || Object.hasOwn(options,key)) return;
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
  const am = seats.find(s => s?.session.period === "am");
  const pm = seats.find(s => s?.session.period === "pm");
  if (!am || !pm || am.week !== pm.week || am.age !== pm.age || am.count !== pm.count ||
      am.schedule !== scheduleFor(pm.session) || pm.schedule !== scheduleFor(am.session) ||
      (am.care && pm.care)) return;
  const {week} = am;
  const {careLabels} = week;
  const label = am.care || pm.care;
  const care = label ? Object.keys(careLabels).find(k => careLabels[k] === label) : "none";
  if (!care || (am.care && care === "after") || (pm.care && care !== "after")) return;

  const table = side.querySelector(".ec-cart__summary");
  if (!table || table.querySelectorAll("tr").length !== 3) return;
  const discount = text(table.querySelector(".ec-cart-summary__row--discount"));
  if (!discount.includes(week.label) || !discount.includes("Full-day pricing")) return;
  // Ecwid includes a hidden second currency amount in textContent.
  const total = table.querySelector(".ec-cart-summary__total")?.innerText.replace(/[,\s]/g, "");
  const {count, age} = am;
  for (const tier of [null, ...week.tiers]) {
    const price = weeklyPrice(week, "full", tier?.key, care);
    if (dollars(price.total * count) !== total || (tier && !discount.includes(tier.label))) continue;
    return {dates:week.dates, camp:week.label === "Summer Camps" ? "Summer Camp" : "Spring Break Camp",
      careLabel:careLabels[care], age, count, morning:am.session.title, afternoon:pm.session.title, care, price, tier};
  }
}

function summary(info) {
  const {count, age, morning, afternoon, price, tier} = info;
  const box = document.createElement("section");
  box.className = "brb-booking";
  box.setAttribute("aria-label", info.camp + " registration");
  function line(tag, label, value) {
    const el = document.createElement(tag);
    el.textContent = label;
    if (value !== undefined) {
      const amount = document.createElement("b");
      amount.textContent = value;
      el.append(amount);
    }
    box.append(el);
    return el;
  }
  line("h2", info.camp);
  line("p", info.dates + " · Ages " + age);
  line("p", count + (count === 1 ? " camper" : " campers") + " · Full day");
  line("div", "AM", morning);
  line("div", "PM", afternoon);
  line("div", "Full-day tuition", dollars(price.base * count)).className = "brb-tuition";
  if (tier) line("div", tier.label + " savings", "−" + dollars(price.savings * count));
  if (price.fee) {
    const [name, hours] = info.careLabel.split(" (");
    line("div", name, dollars(price.fee * count));
    line("p", hours.slice(0,-1));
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
let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; update(); });
}
const account = document.querySelector(".account-page");
if (account) {
  new MutationObserver(schedule).observe(account,{childList:true,subtree:true,characterData:true});
  account.addEventListener("change", schedule);
  window.addEventListener("hashchange", schedule);
  update();
}
