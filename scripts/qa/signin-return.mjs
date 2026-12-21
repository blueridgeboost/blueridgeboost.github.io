// Exercise the built Hugo site in an isolated, offline storefront.
// Run with Hugo serving localhost:1313: node scripts/qa/signin-return.mjs
import {strict as assert} from 'node:assert';
import {chromium} from 'playwright';

const base = new URL(process.env.PREVIEW_URL || 'http://localhost:1313');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
const context = await browser.newContext({viewport:{width:1500,height:900}, serviceWorkers:'block'});
await context.route('**/*', route => new URL(route.request().url()).origin === base.origin
  ? route.continue() : route.abort());
await context.addInitScript(() => {
  if (window.top !== window) return;
  const listeners=[];
  const customer=()=>sessionStorage.qaUser ? {id:42} : null;
  window.xProductBrowser = () => {};
  window.Ecwid = {
    OnSetProfile:{add(fn){listeners.push(fn);}},
    OnPageLoaded:{add(){}},
    Customer:{get(fn){fn(customer());}},
    openPage() {},
    init() {}
  };
  if (sessionStorage.qaLate && location.pathname==='/account/') {
    const ready = window.Ecwid;
    const callbacks = [];
    window.Ecwid = {OnAPILoaded:{add(fn){callbacks.push(fn);}}};
    window.loadForTest = () => {
      window.Ecwid=ready;
      callbacks.forEach(fn=>fn());
    };
  }
  window.loginForTest=()=>{
    sessionStorage.qaUser='yes';
    location.hash='!/~/account';
    listeners.forEach(fn=>fn(customer()));
  };
  window.logoutForTest=()=>{
    delete sessionStorage.qaUser;
    listeners.forEach(fn=>fn(null));
  };
});
const page = await context.newPage();
page.setDefaultTimeout(6000);
const href = path=>new URL(path,base).href;
const go = path=>page.goto(href(path),{waitUntil:'load'});
const authenticate = async () => {
  await page.waitForURL(u=>u.pathname==='/account/' && u.searchParams.has('brb-signin') && u.hash==='#!/~/signin');
  assert.equal(await page.evaluate(()=>!!sessionStorage.qaUser),false);
  await page.evaluate(()=>window.loginForTest());
};
const expectReturn = async path => {
  await page.waitForURL(href(path),{waitUntil:'load'});
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('brb-signin-return')),null);
  assert.equal((await page.locator('.header-signin').textContent()).trim().toLowerCase(),'my account');
  assert.equal(await page.locator('.header-signin').getAttribute('aria-label'),'My Account');
  await page.evaluate(()=>window.logoutForTest());
};
try {
  for (const [path,selector] of [
    ['/?from=summer#camps','.utility-bar__link[href$="/signin"]'],
    ['/stem-lab/#pricing','.header-signin'],
    ['/1-day-camps/?topic=coding','.member-signin-badge__btn'],
    ['/loyalty/','main a[href$="/signin"]'],
    ['/classes/#classes-list','#classes-member-signin'],
    ['/classes/#!/~/product/id=123','.header-signin'],
    ['/account/#!/~/cart','.brb-choice a'],
    ['/camps/','.drawer-signin'],
  ]) {
    const mobile = selector==='.drawer-signin';
    await page.setViewportSize(mobile?{width:390,height:800}:{width:1500,height:900});
    await go(path);
    if (selector==='.brb-choice a') await page.evaluate(()=>{
      document.body.insertAdjacentHTML('beforeend','<div class="ec-cart"><section class="ec-cart__steps"><input id="ec-cart-email-input"></section></div>');
    });
    if (mobile) await page.locator('#menuBtn').click();
    if (selector==='#classes-member-signin') await page.locator('[data-pill="math"]').click();
    const link=page.locator(selector);
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await authenticate();
    await expectReturn(path);
    if (selector==='#classes-member-signin') {
      assert.equal(await page.locator('.classes-filter__pill.is-active').getAttribute('data-pill'),'math');
    }
    console.log('Returned to',path);
  }
  // Opening the drawer expands the header. Measure before opening it, not
  // while it is pushing the page down during a real storefront sign-in.
  for (const width of [1110,390]) {
    await page.setViewportSize({width,height:710});
    await go('/stem-lab/#pricing');
    const heading=page.locator('#plans-title');
    await heading.waitFor();
    await page.waitForFunction(()=>document.querySelector('#plans-title').getBoundingClientRect().top<250);
    const before=await heading.evaluate(el=>Math.round(el.getBoundingClientRect().top));
    await page.locator('#menuBtn').click();
    await page.locator('.drawer-signin').click();
    await authenticate();
    await expectReturn('/stem-lab/#pricing');
    await page.waitForFunction(()=>document.readyState==='complete' && document.fonts.status==='loaded');
    const after=await heading.evaluate(el=>Math.round(el.getBoundingClientRect().top));
    assert.ok(Math.abs(after-before)<5,'Heading moved from '+before+' to '+after+' at '+width);
    console.log('Membership heading restored at',width,before,after);
  }
  await page.setViewportSize({width:1500,height:900});
  await go('/stem-lab/');
  await page.locator('.header-signin').click();
  await page.waitForURL(u=>u.searchParams.has('brb-signin'));
  await page.evaluate(()=>{sessionStorage.qaUser='yes';});
  await page.reload();
  await expectReturn('/stem-lab/');
  console.log('Session restored after page reload');
  await page.setViewportSize({width:1024,height:440});
  await go('/1-day-camps/');
  await page.evaluate(()=>{
    sessionStorage.qaLate='yes';
    document.querySelector('.member-signin-badge__btn').scrollIntoView({block:'center',behavior:'instant'});
  });
  await page.locator('.member-signin-badge__btn').click();
  await page.waitForURL(u=>u.searchParams.has('brb-signin'));
  const position=await page.evaluate(()=>{
    delete sessionStorage.qaLate;
    window.loadForTest();
    return JSON.parse(sessionStorage.getItem('brb-signin-return')).y;
  });
  await authenticate();
  await expectReturn('/1-day-camps/');
  assert.ok(position>0);
  await page.waitForFunction(y=>Math.abs(scrollY-y)<4,position);
  console.log('Restored scroll position when Ecwid initializes late');
  await page.setViewportSize({width:1500,height:900});
  await go('/classes/');
  await page.locator('#classes-member-signin').click();
  await page.waitForURL(u=>u.searchParams.has('brb-signin'));
  await go('/about/');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('brb-signin-return')),null);
  for (const bad of ['expired','external','other-attempt']) {
    await page.evaluate(mode=>{
      const record={url:location.origin+'/classes/',id:'abc',until:Date.now()+30000};
      if(mode==='external')record.url='https://example.org/';
      if(mode==='expired')record.until=1;
      if(mode==='other-attempt')record.id='xyz';
      sessionStorage.setItem('brb-signin-return',JSON.stringify(record));
    },bad);
    await go('/account/?brb-signin=abc#!/~/signin');
    await page.evaluate(()=>window.loginForTest());
    assert.equal(page.url(),href('/account/?brb-signin=abc#!/~/account'));
    await page.evaluate(()=>window.logoutForTest());
  }
  await go('/account/#!/~/signin');
  await page.evaluate(()=>window.loginForTest());
  assert.equal(page.url(),href('/account/#!/~/account'));
  console.log('Direct account access and invalid or abandoned returns stay on the account');
} finally {
  await browser.close();
}
