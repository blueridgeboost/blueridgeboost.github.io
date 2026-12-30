// Every site sign-in link uses the same Ecwid login, including links rendered
// later inside the cart. Only the initiating tab knows the destination.
;(() => {
  const key = 'brb-signin-return';
  const loginHash = '#!/~/signin';
  const account = '/account/';
  const start = new URL(location.href);
  const attempt = start.pathname === account && start.searchParams.get('brb-signin');
  const maxAge = 15 * 60 * 1000;
  let signedIn = false;

  function clear() {
    try { sessionStorage.removeItem(key); } catch (_) {}
  }

  function read() {
    try {
      const record = JSON.parse(sessionStorage.getItem(key));
      if (!record || !(record.until > Date.now() && record.until <= Date.now() + maxAge)) return;
      const url = new URL(record.url);
      if (url.protocol !== location.protocol || url.origin !== location.origin || url.username || url.password ||
          url.hash === loginHash || url.searchParams.has('brb-signin')) return;
      return record;
    } catch (_) { /* Browsing with storage disabled still allows normal sign-in. */ }
  }

  // When a visitor leaves the login screen, don't apply an abandoned sign-in
  // to another account visit. A completed return restores the position once.
  if (!attempt) {
    const record = read();
    clear();
    if (record?.returned && record.url === start.href) {
      document.dispatchEvent(new CustomEvent('brb:after-signin', {detail:record.state}));
      const pill = [...document.querySelectorAll('.classes-filter__pill')]
        .find(el => el.dataset.pill === record.pill && record.pill !== 'all');
      if (pill && !start.hash.startsWith('#!')) pill.click();
      // Section anchors and Ecwid routes have their own position and can
      // move as the page loads. Use pixel restoration only on plain URLs.
      if (record.y > 0 && !start.hash) {
        const controller = new AbortController();
        const stop = () => { observer.disconnect(); controller.abort(); };
        const restore = () => {
          if (location.href === start.href) window.scrollTo({top:record.y, behavior:'instant'});
        };
        const observer = new ResizeObserver(restore);
        observer.observe(document.body);
        for (const event of ['wheel','pointerdown','keydown','touchstart','hashchange','pagehide']) {
          window.addEventListener(event, stop, {signal:controller.signal, passive:true});
        }
        window.addEventListener('load',restore,{once:true,signal:controller.signal});
        setTimeout(stop,4000);
        restore();
      }
    }
  }

  // Scroll anchoring shifts scrollY when the mobile drawer expands the header.
  // Capture the reading position before the menu toggle runs.
  let beforeDrawer;
  document.addEventListener('click', event => {
    if (event.target.closest?.('#menuBtn[aria-expanded="false"]')) {
      beforeDrawer = window.scrollY;
      return;
    }
    const link = event.target.closest?.('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
        event.metaKey || event.altKey || event.shiftKey || link.target === '_blank' ||
        link.origin !== location.origin || link.hash !== loginHash || signedIn || attempt ||
        location.hash === loginHash) return;

    const y = link.closest('#mobileMenu') ? (beforeDrawer ?? window.scrollY) : window.scrollY;
    const destination = new URL(location.href);
    if (link.closest('.brb-choice')) destination.hash = '!/~/cart';
    const login = new URL(account + loginHash, location.origin);
    const id = Date.now().toString(36);
    login.searchParams.set('brb-signin',id);
    const state = {};
    document.dispatchEvent(new CustomEvent('brb:before-signin', {detail:state}));
    try {
      sessionStorage.setItem(key, JSON.stringify({
        id, state, url:destination.href, until:Date.now()+maxAge, y,
        pill:document.querySelector('.classes-filter__pill.is-active')?.dataset.pill
      }));
    } catch (_) { return; }
    event.preventDefault();
    location.assign(login.href);
  }, true);

  // Ecwid's sign-in event includes membership. Customer.get can omit it on
  // return or reload. Keep a short-lived display hint for this tab only.
  function profile(customer, profileChanged = false) {
    signedIn = !!customer?.id;
    let groupId = signedIn ? Number(customer.membership?.id) || null : null;
    const rateKey = 'brb-ecwid-rate';
    try {
      if (groupId) {
        sessionStorage.setItem(rateKey, JSON.stringify({
          customer:customer.id, groupId, until:Date.now()+maxAge
        }));
      } else if (signedIn && !profileChanged && !customer.membership) {
        const hint = JSON.parse(sessionStorage.getItem(rateKey));
        if (hint?.customer === customer.id && hint.until > Date.now()) groupId = hint.groupId;
      }
      if (!groupId) sessionStorage.removeItem(rateKey);
    } catch (_) { /* Direct Ecwid profile updates still work without storage. */ }
    document.dispatchEvent(new CustomEvent('brb:pricing', {detail:{signedIn, groupId}}));
    if (signedIn && attempt) {
      const record = read();
      if (record && record.id === attempt && !record.returned) {
        clear();
        try { sessionStorage.setItem(key,JSON.stringify({...record,returned:true})); } catch (_) {}
        location.replace(record.url);
        return;
      }
    }

    // An intentional account visit must remain available after login.
    for (const link of document.querySelectorAll('header a.header-signin, .drawer-signin, .utility-bar__link[href$="/signin"], #classes-member-signin')) {
      const label = link.querySelector('span')?.firstChild ||
        [...link.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      if (!label) continue;
      link.dataset.guestLabel ??= label.textContent;
      label.textContent = signedIn ? ' My Account' : link.dataset.guestLabel;
      if (link.matches('.header-signin')) link.setAttribute('aria-label',signedIn?'My Account':'Sign in to your member account');
    }
  }

  let bound = false;
  let pendingApi;
  function bind() {
    const store = window.Ecwid;
    if (bound || !store) return;
    if (!store.OnSetProfile?.add || !store.Customer?.get) {
      if (store.OnAPILoaded?.add && pendingApi !== store.OnAPILoaded) {
        pendingApi = store.OnAPILoaded;
        pendingApi.add(bind);
      }
      return;
    }
    bound = true;
    store.OnSetProfile.add(customer => profile(customer, true));
    store.OnPageLoaded?.add?.(() => store.Customer.get(profile));
    store.Customer.get(profile);
  }
  // Ecwid may be included by the storefront itself or loaded after first paint.
  document.addEventListener('load', event => {
    if (event.target.tagName === 'SCRIPT') bind();
  }, true);
  window.addEventListener('load',bind);
  window.addEventListener('pageshow',event => {
    if (event.persisted && bound) window.Ecwid.Customer.get(profile);
  });
  document.addEventListener('ecwid-ready',bind);
  bind();
})();
