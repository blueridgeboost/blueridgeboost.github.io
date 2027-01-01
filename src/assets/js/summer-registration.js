import {pricePlan} from "./camp-pricing.js";
import {allowsCare} from "./spring-cart.js";
import {prepareCampCart} from "./spring-checkout.js";
import {summerWeek, selection, periods, validate, registrations, bands} from "./summer-week.js";

const get = id => document.getElementById("su-" + id);
const {weeks: data, rates, images} = JSON.parse(document.getElementById("summer-data").textContent);
const weeks = data.map((week, i) => summerWeek(week, i, rates));
const times = {am:"9 AM – noon", pm:"1–4 PM"};
const care = {none:"No extended care", before:"Before care", after:"After care", both:"Before + after"};
const schedules = {full:"Full day", am:"AM only", pm:"PM only"};
const money = cents => (cents / 100).toLocaleString("en-US", {style:"currency", currency:"USD"});
const empty = (week, age = "", schedule = "full") => ({week, age, schedule, am:"", pm:"", care:"none"});
const initial = Number(new URL(location.href).searchParams.get("week")) - 1;
let draft = empty(weeks[initial] ? initial : 0);
let saved = [], editing = -1, tier = null, pending = false;
const review = get("review"), project = get("project");
const planFor = choices => pricePlan(choices.map(choice => ({week:weeks[choice.week],choice})),tier?.key);
function preview(choice) {
  const choices = saved.slice();
  const index = editing < 0 ? choices.length : editing;
  choices[index] = choice;
  return planFor(choices).lines[index];
}
function discountName(line) {
  return line.packageWeeks ? line.packageWeeks + "+ week rate" : tier.label + " loyalty";
}
function savingsSummary(plan) {
  const entries = [];
  if (plan.packageSavings) entries.push(["Multi-week savings", money(plan.packageSavings)]);
  if (plan.loyaltySavings) entries.push([tier.label + " loyalty savings", money(plan.loyaltySavings)]);
  return entries;
}
function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function action(text, fn, cls = "su-text") {
  const button = node("button", text, cls);
  button.onclick = fn;
  return button;
}
function row(title, value, cls = "") {
  const line = node("div", "", "su-row " + cls);
  line.append(node("span", title), node("strong", value));
  return line;
}
function campCover(session, variant) {
  const img = node("img", "", "su-cover");
  img.alt = ""; // The session title, date and time are already in the planner.
  img.width = variant === "preview" ? 480 : 720;
  img.height = variant === "preview" ? 348 : 720;
  img.loading = "lazy";
  img.src = images[session.id][variant];
  return img;
}

function showProject(session) {
  const w = weeks[draft.week];
  get("project-when").textContent = w.dates + " · " + times[session.period];
  get("project-title").textContent = session.title;
  const body = get("days");
  body.replaceChildren();
  if (images[session.id]) body.append(campCover(session, "cover"));
  for (const group of session.groups) {
    if (draft.age && (group.age === "9–12") !== (draft.age === "9–12")) continue;
    const list = node("dl");
    group.days.forEach((day,i) => {
      list.append(node("dt", ["Monday","Tuesday","Wednesday","Thursday","Friday"][5-w.days+i]), node("dd", day));
    });
    body.append(node("h3", "Ages " + group.age + " · " + group.project), node("p", group.intro), list);
    if (group.bonus) body.append(node("strong", "Extra challenge"), node("p", group.bonus));
  }
  project.showModal();
  project.scrollTop = 0;
}

function drawTracks(w) {
  const grid = get("tracks");
  grid.replaceChildren();
  for (const track of w.tracks) {
    const sessions = w.sessions.filter(s => s.topic === track.name && periods(draft.schedule).includes(s.period));
    if (draft.age && !sessions[0].ages.includes(draft.age)) continue;
    const card = node("article", "", "su-card");
    card.append(node("h3", track.name));
    for (const s of sessions) {
      const section = node("div", "", "su-session");
      const pick = action("", () => {
        draft[s.period] = s.key;
        refresh();
      }, "su-pick");
      pick.dataset.key = s.key;
      if (images[s.id]) pick.append(campCover(s, "preview"));
      const labels = draft.age ? [s.groups[draft.age === "9–12" ? 1 : 0].age] : s.groups.map(g => g.age);
      pick.append(node("span", s.period.toUpperCase() + " · " + times[s.period]), node("strong", s.title),
        node("small", "Ages " + labels.join(" and ")));
      const info = action("Daily activities", () => showProject(s));
      info.setAttribute("aria-label", "Daily activities for " + s.title);
      section.append(pick, info);
      card.append(section);
    }
    if (draft.schedule === "full") {
      const pair = action("Choose both sessions", () => {
        for (const s of sessions) draft[s.period] = s.key;
        refresh();
      }, "su-secondary");
      pair.setAttribute("aria-label", "Choose both " + track.name + " sessions");
      card.append(pair);
    }
    grid.append(card);
  }
}

function refresh() {
  const w = weeks[draft.week];
  get("message").textContent = "";
  get("jump").hidden = !periods(draft.schedule).every(p => selection(w, draft, p));
  const line = preview(draft);
  get("jump").textContent = draft.age ? "Review week · " + money(line.total) + " ↓" : "Choose an age group ↑";
  get("title").textContent = w.dates + " · " + schedules[draft.schedule];
  document.querySelectorAll(".su-pick").forEach(b =>
    b.setAttribute("aria-pressed", [draft.am, draft.pm].includes(b.dataset.key)));
  get("picks").replaceChildren();
  for (const period of periods(draft.schedule)) {
    if (period === "pm" && draft.schedule === "full")
      get("picks").append(node("p", "Noon–1 PM · Supervised lunch", "su-lunch"));
    const s = selection(w, draft, period);
    get("picks").append(node("strong", times[period]), node("p", s ? s.title : period === "am" ? "Choose a morning camp" : "Choose an afternoon camp"));
  }
  const {base, savings, fee, total} = line;
  const kind = draft.schedule === "full" ? "full-day" : "half-day";
  get("offer").textContent = line.packageWeeks
    ? "The multi-week rate covers all " + line.count + " " + kind + " weeks."
    : line.count >= 3 && savings
      ? "Your loyalty rate gives you the best price for these " + kind + " weeks."
      : "Add this week to your plan, then choose more weeks or add another camper.";
  get("hours").textContent = rates.careLabels[draft.care] || "";
  const bill = get("bill");
  bill.replaceChildren(row("Tuition", money(base)));
  if (savings) bill.append(row(discountName(line), "−" + money(savings), "su-discount"));
  if (fee) bill.append(row(care[draft.care], money(fee)));
  bill.append(row("Week total", money(total), "su-total"));
  get("add").textContent = !draft.age ? "Choose a camper’s age ↑" : editing === -1 ? "Add to plan →" : "Save changes";
  get("view").hidden = get("back").hidden = !saved.length;
  get("view").textContent = "Review plan (" + saved.length + ")";
}

function draw() {
  const w = weeks[draft.week];
  get("week").value = w.index;
  get("age").value = draft.age;
  get("date").textContent = w.dates + (w.days === 4 ? " · Tuesday–Friday" : " · Monday–Friday");
  document.querySelectorAll(".summer [data-week]").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.week) === w.index));
  document.querySelectorAll(".summer [data-schedule]").forEach(b => {
    b.setAttribute("aria-pressed", b.dataset.schedule === draft.schedule);
    b.querySelector("strong").textContent = money(preview({...draft,schedule:b.dataset.schedule,care:"none"}).total);
  });
  get("help").textContent = (draft.schedule === "full" ? "Select one AM and one PM camp. Mix topics or choose both sessions in one camp." :
    "Select one camp for " + times[draft.schedule] + ".") +
    (draft.age === "6–7" && w.tracks.some(t => t.key === "roblox") ? " Roblox starts at age 8." :
      !draft.age || draft.age === "8–9" ? " At age 9, choose 9–12 for a bigger challenge." : "");
  if (!allowsCare(draft.schedule, draft.care)) draft.care = "none";
  get("care").replaceChildren();
  for (const [key, name] of Object.entries(care)) {
    if (!allowsCare(draft.schedule, key)) continue;
    const suffix = key === "none" ? "" : " +" + money(w.care[key]);
    get("care").add(new Option(name + suffix, key));
  }
  get("care").value = draft.care;
  drawTracks(w);
  refresh();
}

function changeWeek(index) {
  if (draft.week === index) return;
  editing = -1;
  draft = empty(index, draft.age, draft.schedule);
  syncWeek();
}
function syncWeek() {
  const url = new URL(location.href);
  url.searchParams.set("week", draft.week + 1);
  history.replaceState(history.state, "", url);
  draw();
}
document.querySelectorAll(".summer [data-week]").forEach(b => b.onclick = () => changeWeek(Number(b.dataset.week)));
get("week").onchange = e => changeWeek(Number(e.target.value));
document.querySelectorAll(".summer [data-schedule]").forEach(b => b.onclick = () => {
  draft.schedule = b.dataset.schedule;
  draw();
});
get("age").onchange = e => {
  draft.age = e.target.value;
  for (const p of ["am","pm"]) if (!selection(weeks[draft.week], draft, p)) draft[p] = "";
  draw();
};
get("care").onchange = e => { draft.care = e.target.value; refresh(); };
document.querySelectorAll(".summer [data-close]").forEach(b => b.onclick = () => b.closest("dialog").close());

function describe(c, line) {
  const w = weeks[c.week];
  const lines = [w.dates + ", 2027 · Ages " + c.age + " · " + schedules[c.schedule]];
  for (const period of periods(c.schedule)) {
    const s = selection(w, c, period);
    if (period === "pm" && c.schedule === "full") lines.push("Noon–1 PM · Supervised lunch");
    lines.push(times[period] + " · " + s.topic + " · " + s.title);
  }
  const {base, savings, fee, total} = line;
  lines.push("Tuition " + money(base) + (savings ? " − " + money(savings) + " (" + discountName(line) + ")" : ""));
  if (fee) lines.push(rates.careLabels[c.care] + " +" + money(fee));
  lines.push("Subtotal " + money(total));
  return lines;
}
function begin(c, index = -1) {
  editing = index;
  draft = {...c};
  review.close();
  syncWeek();
  const target = index < 0 && c.age ? document.getElementById("camp-store") : get("focus");
  target.scrollIntoView({block:"start"});
  if (index >= 0) get("focus").focus({preventScroll:true});
}
function showReview() {
  const body = get("items");
  body.replaceChildren();
  get("status").textContent = "";
  const plan = planFor(saved);
  get("savings").replaceChildren(...savingsSummary(plan).map(([label,value])=>row(label,value)));
  saved.forEach((c, i) => {
    const item = node("article");
    const [title, ...lines] = describe(c,plan.lines[i]);
    item.append(node("h3", title), ...lines.map(line => node("p", line)));
    item.append(action("Edit", () => begin(c, i)), action("Remove", () => {
      saved.splice(i, 1);
      if (editing === i) editing = -1;
      else if (editing > i) editing--;
      draw();
      if (saved.length) showReview();
      else review.close();
    }));
    body.append(item);
  });
  get("total").textContent = money(plan.total);
  if (!review.open) review.showModal();
  review.scrollTop = 0;
}
get("jump").onclick = () => {
  const target = get(draft.age ? "summary" : "age");
  target.scrollIntoView({block:"start"});
  target.focus({preventScroll:true});
};
get("add").onclick = () => {
  const error = validate(weeks[draft.week], draft);
  if (error) {
    get("message").textContent = error;
    const el = !draft.age ? get("age") : document.querySelector(".su-pick[data-key$='-" +
      periods(draft.schedule).find(p => !draft[p]) + "']");
    el?.scrollIntoView({block:"center"});
    el?.focus({preventScroll:true});
    return;
  }
  if (editing < 0) editing = saved.length;
  saved[editing] = {...draft};
  refresh();
  showReview();
};
get("back").onclick = get("view").onclick = showReview;
get("next").onclick = () => begin(empty((draft.week + 1) % weeks.length, draft.age, draft.schedule));
get("other").onclick = () => begin(empty(draft.week));
get("download")?.addEventListener("click", () => {
  const plan = planFor(saved);
  const lines = ["Blue Ridge Boost · Summer 2027 · Plan only, no seats reserved", "2171 Ivy Road, Charlottesville", "",
    ...saved.flatMap((c,i) => [...describe(c,plan.lines[i]), ""]),
    ...savingsSummary(plan).map(entry=>entry.join(" ")), "Estimated total " + money(plan.total)];
  const link = node("a");
  link.href = URL.createObjectURL(new Blob([lines.join("\r\n")], {type:"text/plain;charset=utf-8"}));
  link.download = "Blue-Ridge-Boost-Summer-2027.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

document.addEventListener("brb:before-signin", ({detail}) => {
  detail.summer = {draft, saved, editing};
});
document.addEventListener("brb:after-signin", ({detail}) => {
  const state = detail?.summer;
  const valid = c => c && Number.isInteger(c.week) && weeks[c.week] &&
    (bands.includes(c.age) || c.age === "") && Object.hasOwn(schedules, c.schedule) && Object.hasOwn(care, c.care);
  if (!valid(state?.draft) || !Array.isArray(state.saved) ||
      !state.saved.every(c => valid(c) && !validate(weeks[c.week], c))) return;
  ({draft, saved} = state);
  editing = Number.isInteger(state.editing) && saved[state.editing] ? state.editing : -1;
  draw();
});
document.addEventListener("brb:pricing", ({detail:{signedIn, groupId}}) => {
  tier = signedIn && groupId ? rates.tiers.find(t => t.groupId === groupId) : null;
  get("login").hidden = signedIn;
  get("member").textContent = !signedIn ? "" : tier ? tier.label + " · " + tier.percent + "% off tuition" : "Signed in · Standard rates";
  draw();
  if (review.open && !pending) showReview();
});
review.addEventListener("cancel", e => { if (pending) e.preventDefault(); });
get("checkout")?.addEventListener("click", async () => {
  if (pending || !saved.length) return;
  pending = true;
  const buttons = review.querySelectorAll("button");
  buttons.forEach(b => b.disabled = true);
  const currentTier = tier?.key;
  get("status").textContent = "Checking prices and availability…";
  get("cart").hidden = true;
  try {
    await prepareCampCart(window.Ecwid?.Cart, registrations(weeks, saved), currentTier);
    if (tier?.key !== currentTier) throw Error("Your sign-in changed. Check your cart before paying.");
    await window.brbWaitForCartTags?.();
    location.assign(get("cart").href);
  } catch (err) {
    showReview();
    get("status").textContent = err.message;
    get("cart").hidden = false;
  } finally {
    pending = false;
    buttons.forEach(b => b.disabled = false);
  }
});
draw();
