import { addRegistration, previewCart, productDrafts } from "../../src/assets/js/spring-cart.js";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await b.newPage({ viewport: { width: 1420, height: 1050 } });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await page.route("**/*", (r) =>
    new URL(r.request().url()).hostname === "localhost" ? r.continue() : r.abort(),
  );
  const base = "http://localhost:1313";
  await page.goto(base + "/spring-break-camps/", { waitUntil: "load" });
  page.setDefaultTimeout(3000);
  const find = (s) => page.locator(s);
  const click = (s) => find(s).click();
  const value = (s) => find(s).textContent();
  const schedule = (s) => click("[name=schedule][value=" + s + "]");
  const week = JSON.parse(await value("#spring-week"));
  assert.equal(new Set(week.sessions.map((s) => s.id)).size, 6);
  assert(week.sessions.every((s) => Number.isSafeInteger(s.id) && s.id > 0));
  assert.equal(await find("#sb-camper, .sb-planner input[type=text]").count(), 0);
  const drafts = productDrafts(week);
  assert.equal(new Set(drafts.map((d) => d.sku)).size, 6);
  assert(drafts.every((d) => !d.enabled && d.quantity === 0 && d.price === 374.99));
  assert(
    drafts.every(
      (d) => d.options.length === 1 && d.options[0].type === "SELECT" && d.options[0].choices.length,
    ),
  );
  assert.equal(await find("#my-store-106136041").count(), 0);
  const prices = [
    ["", 49999, 37499],
    ["tier1", 48499, 36374],
    ["tier2", 45499, 34124],
    ["tier3", 42499, 31874],
  ];
  const dollars = (cents) => "$" + (cents / 100).toFixed(2);
  let cases = 0;
  for (const [level, full, half] of prices) {
    await find("#sb-tier").selectOption(level);
    for (const length of ["am", "pm", "full"]) {
      await schedule(length);
      assert.equal(await value("#sb-total"), dollars(length === "full" ? full : half));
      for (const age of ["6–9", "9–12"]) {
        const slots = (period) =>
          length === "full" || length === period
            ? week.sessions.filter((s) => s.period === period && s.ages.includes(age)).map((s) => s.key)
            : [""];
        for (const am of slots("am"))
          for (const pm of slots("pm")) {
            const cart = previewCart(week);
            await addRegistration(cart, week, { schedule: length, age, am, pm });
            for (const applied of [true, false]) {
              const quote = cart.quote(level, applied);
              assert.equal(quote.total, length === "full" ? full : half);
              cases++;
            }
          }
      }
    }
  }
  console.log(cases, "cart and tier checks passed");
  const choice = { schedule: "full", am: "lego", pm: "roblox", age: "6–9" };
  const cart = previewCart(week);
  await addRegistration(cart, week, { ...choice, schedule: "am" });
  await addRegistration(cart, week, { ...choice, schedule: "pm" });
  assert.equal(cart.quote("tier2").total, 68248);
  const siblings = previewCart(week);
  await addRegistration(siblings, week, choice);
  await addRegistration(siblings, week, choice);
  assert.equal(siblings.quote("tier2", true).total, 90998);
  await assert.rejects(addRegistration(cart, week, { ...choice, am: "python" }), /eligible/);
  const pm = week.sessions.find((s) => s.key === "roblox");
  pm.capacity = 1;
  await assert.rejects(addRegistration(cart, week, { ...choice }), /unavailable/);
  assert.equal(cart.quote("").subtotal, 74998);
  console.log(
    "Independent campers, identical sibling schedules, ineligible ages and sold-out rollback passed",
  );

  await click(".sb-age label:last-child");
  await click("[data-am=python]");
  await click(".sb-age label:first-child");
  assert.equal(await find("#python").isVisible(), false);
  assert.equal(await find("[data-am=python]").isVisible(), false);
  assert.equal(await value("#sb-am"), "Choose a camp");
  assert.equal(await find("#roblox input").isChecked(), true);
  await click("[data-am=lego]");
  await click("label[for=pick-minecraft-redstone]");
  assert.equal(await value("#sb-pm"), "Minecraft Redstone Escape");
  await find("#sb-tier").selectOption("tier2");
  await click(".sb-primary[type=submit]");
  assert.equal(await value("#sb-bill-total"), "$454.99");
  await click("#sb-another");
  await schedule("pm");
  assert(!(await find("#am").isVisible()));
  assert(!(await find(".sb-pairs").isVisible()));
  await click(".sb-age label:first-child");
  await click("label[for=pick-roblox]");
  await click(".sb-primary[type=submit]");
  assert.equal(await value("#sb-bill-total"), "$796.23");
  assert.match(await value("#sb-registrations"), /Camper 1.*Camper 2/s);
  assert.equal(await value("#sb-savings"), "−$78.75");
  assert.equal(await find("#sb-registrations section").count(), 2);
  await find("#sb-registrations button").first().click();
  await schedule("am");
  await click(".sb-primary[type=submit]");
  assert.equal(await value("#sb-bill-total"), "$682.48");
  await find("#sb-registrations button").last().click();
  assert.equal(await value("#sb-bill-total"), "$341.24");
  await click(".sb-close");
  await schedule("full");
  await click(".sb-age label:last-child");
  await click("[data-am=python]");
  for (const width of [1400, 1110, 900, 375, 320]) {
    await page.setViewportSize({ width, height: 850 });
    const overflowing = () =>
      find(".sb-planner").evaluate((el) =>
        [el, ...el.querySelectorAll("article,fieldset,.sb-summary,.sb-row,.sb-age-options,dialog")]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.className),
      );
    assert.deepEqual(await overflowing(), [], String(width));
    const toggles = await find(".spring-plan summary").all();
    assert.equal(toggles.length, 6);
    for (const t of toggles) await t.click();
    assert.equal(await find(".spring-plan dt:visible").count(), 30);
    assert.deepEqual(await overflowing(), [], String(width) + " opened");
    for (const t of toggles) await t.click();
    await click(".sb-primary[type=submit]");
    assert.equal(await value("#sb-bill-total"), "$454.99");
    assert.deepEqual(await overflowing(), [], String(width) + " review");
    await click(".sb-close");
    console.log(width, "layout, schedules and review passed");
  }
  // The summer pricing page embeds an unrelated live Ecwid category browser.
  await page.addInitScript(() => {
    window.xProductBrowser = () => {};
  });
  for (const [path, table] of [
    ["summer-camps", ".camp-loyalty-table"],
    ["loyalty", ".loyalty-savings"],
  ]) {
    await page.goto(base + "/" + path + "/", { waitUntil: "domcontentloaded" });
    const tableText = await find(table).innerText();
    for (const [, full, half] of prices.slice(1)) {
      assert(tableText.includes(dollars(full)) && tableText.includes(dollars(half)), path + " prices");
    }
    console.log(path, "all six loyalty prices passed");
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
