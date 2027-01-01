import { prepareCart } from "./spring-checkout.js";
import { addRegistration, previewCart, registrationLines, weeklyPrice, allowsCare, careLabels } from "./spring-cart.js";

const byId = (id) => document.getElementById(id);
const form = byId("camp-store");
const week = JSON.parse(byId("spring-week").textContent);
let tierKey = "";
const review = form.querySelector("dialog");
const money = (cents) => "$" + (cents / 100).toFixed(2);
const selected = (key) => form.elements.namedItem(key).value;
const session = (key) => week.sessions.find((s) => s.key === key);
const schedules = { full: "Full day", am: "Morning only", pm: "Afternoon only" };
const pairs = [...form.querySelectorAll("[data-am]")];
const eligible = (s, age) => !age || s.ages.includes(age);
const saved = [];
const choiceKeys = ["schedule", "age", "am", "pm", "care"];
let editing = 0;

function savings(labelId, valueId, amount) {
  const label = byId(labelId);
  label.parentElement.hidden = !amount;
  const level = week.tiers.find((t) => t.key === tierKey);
  label.textContent = level ? level.label + " · " + level.percent + "% off" : "";
  byId(valueId).textContent = "−" + money(amount);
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
    input.disabled = card.hidden || (schedule !== "full" && schedule !== s.period);
    card.querySelectorAll("[data-ages]").forEach((el) => (el.hidden = !!age && el.dataset.ages !== age));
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
  byId("sb-format").textContent = schedules[schedule] + (age ? " · Ages " + age : "");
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
  form.querySelector(".sb-schedule legend span").textContent =
    (week.tiers.find((t) => t.key === tierKey)?.label || "Standard") + " · Per camper, per week";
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
  for (const key of choiceKeys) {
    for (const radio of form.querySelectorAll("[name=" + key + "]")) {
      radio.checked = radio.value === (choice?.[key] || (key === "schedule" ? "full" : key === "care" ? "none" : ""));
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
    append(row, "h3", "Camper " + (i + 1) + " · Ages " + choice.age);
    append(row, "strong", schedules[choice.schedule] + " · " + money(rate.total));
    if (choice.am) append(row, "p", "9 AM – noon · " + session(choice.am).title);
    if (choice.schedule === "full") append(row, "p", "Noon – 1 PM · Supervised lunch");
    if (choice.pm) append(row, "p", "1 – 4 PM · " + session(choice.pm).title);
    append(row, "p", rate.fee ? careLabels[choice.care] + " · " + money(rate.fee) : "No extended care");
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

// Keep only anonymous camp selections in the existing, short-lived sign-in return.
document.addEventListener("brb:before-signin", ({ detail }) => {
  detail.spring = {
    dates: week.dates,
    saved,
    editing,
    current: Object.fromEntries(choiceKeys.map((key) => [key, selected(key)])),
  };
});
document.addEventListener("brb:after-signin", ({ detail }) => {
  const draft = detail?.spring;
  if (
    draft?.dates !== week.dates ||
    !Array.isArray(draft.saved) ||
    !Number.isInteger(draft.editing) ||
    draft.editing < 0 ||
    draft.editing > draft.saved.length
  )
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

const signIn = form.querySelector(".sb-signin");
const signOut = byId("sb-signout");
const accountTitle = byId("sb-account-title");
const accountNote = byId("sb-account-note");
const guestTitle = accountTitle.textContent;
const guestNote = accountNote.textContent;

signOut.addEventListener("click", () => {
  const customer = window.Ecwid?.Customer;
  if (!customer?.signOut) {
    location.assign("/account/#!/~/account");
    return;
  }
  signOut.disabled = true;
  customer.signOut((success) => {
    signOut.disabled = false;
    if (!success) accountNote.textContent = "We couldn’t sign you out. Please try again.";
    // Ecwid's profile change updates the header and all prices together.
  });
});

document.addEventListener("brb:pricing", ({ detail: { signedIn, groupId } }) => {
  const tier = signedIn && groupId ? week.tiers.find((t) => t.groupId === groupId) : null;
  signIn.hidden = signedIn;
  signOut.hidden = !signedIn;
  byId("sb-account-info").hidden = !signedIn || !!tier;
  if (tier) {
    accountTitle.textContent = "Signed in · " + tier.label;
    accountNote.textContent =
      "Your " + tier.percent + "% discount is included in all half-day and full-day prices.";
  } else {
    accountTitle.textContent = signedIn ? "Signed in · Standard pricing" : guestTitle;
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

// Only the explicitly opened build renders a cart button.
const checkout = byId("sb-checkout");
if (checkout) {
  const message = byId("sb-cart-message");
  const link = byId("sb-cart-link");
  let pending = false;
  review.addEventListener("cancel", (event) => { if (pending) event.preventDefault(); });
  review.addEventListener("close", () => {
    message.textContent = "";
    link.hidden = true;
  });
  checkout.addEventListener("click", async () => {
    if (pending || !saved.length) return;
    pending = true;
    const buttons = [...review.querySelectorAll("button")];
    buttons.forEach(button => button.disabled = true);
    message.textContent = "Checking availability and pricing…";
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
      buttons.forEach(button => button.disabled = false);
    }
  });
}
