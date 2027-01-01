import { addRegistration, previewCart, productDrafts } from "../../src/assets/js/spring-cart.js";
import workerWeek from "../../workers/stripe-lab/spring-week.json" with { type: "json" };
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
  // Use Ecwid-shaped profiles without contacting the live storefront.
  await page.addInitScript(() => {
    const listeners = [];
    window.xProductBrowser = () => {};
    window.Ecwid = {
      OnSetProfile: {
        add(fn) {
          listeners.push(fn);
        },
      },
      Customer: {
        signOut(done) {
          window.setProfileForTest(null);
          done(true);
        },
        get(fn) {
          fn(sessionStorage.qaCustomer ? { id: Number(sessionStorage.qaCustomer) } : null);
        },
      },
      init() {},
      openPage() {},
    };
    window.setProfileForTest = (groupId) => {
      if (groupId === null) delete sessionStorage.qaCustomer;
      else sessionStorage.qaCustomer = "42";
      const customer = groupId === null ? null : { id: 42 };
      if (groupId) customer.membership = { id: groupId };
      listeners.forEach((fn) => fn(customer));
    };
  });
  const setProfile = (group) => page.evaluate((id) => window.setProfileForTest(id), group);
  const groups = { "": null, tier1: 28911501, tier2: 28911502, tier3: 28911751 };
  const base = "http://localhost:" + Number(process.env.SPRING_QA_PORT || 1313);
  await page.goto(base + "/spring-break-camps/", { waitUntil: "load" });
  page.setDefaultTimeout(3000);
  const find = (s) => page.locator(s);
  const click = (s) => find(s).click();
  const value = (s) => find(s).textContent();
  const schedule = (s) => click("[name=schedule][value=" + s + "]");
  assert.equal(await find(".sb-planner").count(), 1, "The static build must include the planner");
  const open = await find("#sb-checkout").count() === 1;
  if (!open) assert.match(await value(".spring-status"), /Registration is not open yet/);
  const week = JSON.parse(await value("#spring-week"));
  assert.deepEqual(week, workerWeek, "Published prices and products must match the discount service");
  assert.equal(new Set(week.sessions.map((s) => s.id)).size, 6);
  assert(week.sessions.every((s) => Number.isSafeInteger(s.id) && s.id > 0));
  assert.equal(await find("#sb-camper, .sb-planner input[type=text]").count(), 0);
  if (open) {
    // This browser test blocks every external request, even when the local
    // production fixture renders the live checkout button.
    await page.evaluate(() => {
      const items = [];
      window.Ecwid.Cart = {
        get(done) { done({ items: structuredClone(items), total: 499.99 }); },
        addProduct({ id, options, quantity, callback }) {
          items.push({ product: { id }, options, quantity });
          callback(true);
        },
        removeProduct(i, done) { items.splice(i, 1); done(true); },
      };
    });
    await click(".sb-age label:first-child");
    await click("[data-am=lego]");
    await click(".sb-primary[type=submit]");
    await click("#sb-checkout");
    await page.waitForURL(/\/account\/#!\/~\/cart$/);
    console.log("Enabled build handed off to the simulated cart");
    await page.goto(base + "/spring-break-camps/", { waitUntil: "load" });
  }
  const drafts = productDrafts(week);
  assert.equal(new Set(drafts.map((d) => d.sku)).size, 6);
  assert(drafts.every((d) => !d.enabled && d.quantity === (/-(LEGO|SPHERO)$/.test(d.sku) ? 18 : 16) && d.price === 374.99));
  assert(
    drafts.every(
      (d) => d.options.length === 3 && d.options[0].type === "SELECT" && d.options[0].choices.length &&
          d.options[2].name === "Extended care" && !d.options[2].required,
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
  assert.equal(await find("#sb-tier").count(), 0);
  assert.doesNotMatch(await find(".sb-planner").innerText(), /Preview loyalty pricing/i);
  assert.equal(await find(".sb-signin:visible").count(), 1);
  const login = find(".sb-signin");
  assert.equal(await login.getAttribute("href"), "/account/#!/~/signin");
  assert.match(await login.innerText(), /Sign in for loyalty pricing/);
  assert.equal(await find("#sb-signout").isVisible(), false);
  for (const group of [0, 999]) {
    await setProfile(group);
    assert.equal(await find(".sb-signin:visible").count(), 0);
    assert.equal(await value("#sb-total"), "$499.99");
    assert.equal(await value("#sb-account-title"), "Signed in · Standard pricing");
    assert.match(await value("#sb-account-note"), /No camp discount/);
    assert(await find("#sb-account-info").isVisible());
    await click("#sb-signout");
    assert(await login.isVisible());
  }
  for (const [level, full, half] of prices) {
    await setProfile(groups[level]);
    assert.equal(await find(".sb-signin:visible").count(), level ? 0 : 1);
    if (level) {
      const tier = week.tiers.find((t) => t.key === level);
      assert.equal(await value("#sb-account-title"), "Signed in · " + tier.label);
      assert((await value("#sb-account-note")).includes(tier.percent + "%"));
      assert(!(await find("#sb-account-info").isVisible()));
    }
    assert.equal(await value("#sb-upgrade"), dollars((full - half) / 5).replace(/\.00$/, ""));
    assert.deepEqual(await find(".sb-choice b").allTextContents(), [full, half, half].map(dollars));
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
  const care = (v) => click('[name=care][value='+v+']');
  await setProfile(null);
  await click(".sb-age label:first-child");
  await click("[data-am=lego]");
  await care("both");
  assert.equal(await value("#sb-total"), "$628.99");
  await setProfile(groups.tier3);
  assert.equal(await value("#sb-total"), "$553.99");
  await click(".sb-primary[type=submit]");
  assert.equal(await value("#sb-review-care"), "$129.00");
  assert.equal(await value("#sb-savings"), "−$75.00");
  await click("#sb-another");
  assert(await find("[name=care][value=none]").isChecked());
  await schedule("pm");
  assert.equal(await find("[name=care]:visible").count(),2);
  await care("after");
  await click(".sb-age label:first-child");
  await click("label[for=pick-roblox]");
  await click(".sb-primary[type=submit]");
  assert.equal(await value("#sb-bill-total"), "$971.73");
  assert.equal(await value("#sb-review-care"), "$228.00");
  await find("#sb-registrations button").first().click();
  assert(await find("[name=care][value=both]").isChecked());
  await schedule("am");
  assert(await find("[name=care][value=none]").isChecked());
  assert.equal(await find("[name=care]:visible").count(),2);
  await care("before");
  assert.equal(await value("#sb-total"), "$367.74");
  await setProfile(null);
  await page.reload();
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
  await setProfile(null);
  assert.equal(await value("#sb-total"), "$499.99");
  await click(".sb-primary[type=submit]");
  await click("#sb-another");
  await schedule("am");
  await click(".sb-age label:last-child");
  await click("label[for=pick-python]");
  const campUrl = page.url();
  await click(".sb-signin:visible");
  await page.waitForURL(/\/account\/\?brb-signin=.*#!\/\~\/signin$/);
  await setProfile(groups.tier2);
  await page.waitForURL(campUrl);
  await page.waitForLoadState();
  assert.equal(await find(".sb-signin:visible").count(), 0);
  assert.equal(await value("#sb-total"), "$341.24");
  assert.equal(await find("#pick-python").isChecked(), true);
  await click("#sb-return");
  assert.equal(await value("#sb-bill-total"), "$454.99");
  await setProfile(null);
  assert.equal(await value("#sb-bill-total"), "$499.99");
  await setProfile(groups.tier2);
  assert.equal(await value("#sb-bill-total"), "$454.99");
  await click(".sb-close");
  await click(".sb-primary[type=submit]");
  assert.equal(await value("#sb-bill-total"), "$796.23");
  await find("#sb-registrations button").last().click();
  await click(".sb-edit");
  assert.equal(await value("#sb-pm"), "Minecraft Redstone Escape");
  console.log("Guest, general, unknown, logout and sign-in return with saved and in-progress choices passed");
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
        [
          el,
          ...el.querySelectorAll("article,fieldset,.sb-loyalty,.sb-summary,.sb-row,.sb-age-options,dialog"),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.className),
      );
    await setProfile(null);
    assert.equal(await find(".sb-signin:visible").count(), 1);
    const button = await login.boundingBox();
    const choices = await find(".sb-schedule").boundingBox();
    assert(
      button.y + button.height <= choices.y && button.height >= 44,
      "Sign-in precedes prices at " + width,
    );
    assert.deepEqual(await overflowing(), [], String(width) + " signed out");
    await setProfile(groups.tier2);
    assert.deepEqual(await overflowing(), [], String(width));
    await click("#sb-signout");
    assert(await login.isVisible());
    assert.equal(await value("#sb-total"), "$499.99");
    assert(await find("#pick-python").isChecked());
    await setProfile(groups.tier2);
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
  await page.reload();
  assert.equal(await value("#sb-total"), "$454.99");
  await page.evaluate(() => {
    sessionStorage.qaCustomer = "43";
  });
  await page.reload();
  assert.equal(await value("#sb-total"), "$499.99");
  await setProfile(groups.tier3);
  await setProfile(0);
  await page.reload();
  assert.equal(await value("#sb-total"), "$499.99");
  console.log("Rate restored on reload and cleared for another account or change to standard");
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
