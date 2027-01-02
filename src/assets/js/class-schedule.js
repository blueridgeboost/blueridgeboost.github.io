(() => {
  const list = document.querySelector('#classes-list');
  const store = document.querySelector('#cg-store');
  const widget = store.querySelector('#my-store-106136041');
  const summary = store.querySelector('#cg-summary');
  const buttons = [...list.querySelectorAll('[data-pill]')];
  const cards = [...list.querySelectorAll('[data-course]')];
  const filters = new Map(buttons.map(button => [button.dataset.pill, button]));
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const money = cents => '$' + (cents / 100).toFixed(2).replace(/\.00$/, '');
  const rows = card => [...card.querySelectorAll('[data-start]:not([hidden])')];

  // Only advertise blocks that haven't started. The store controls availability.
  for (const row of list.querySelectorAll('[data-start]')) row.hidden = row.dataset.start < today;
  for (const button of buttons) {
    const key = button.dataset.pill;
    if (key === 'homeschool') continue;
    const prices = cards.filter(c => c.dataset.subject === key || key === 'all')
      .flatMap(rows).map(row => Number(row.dataset.cents));
    const label = button.querySelector('span');
    if (prices.length) label.textContent = (new Set(prices).size > 1 ? 'From ' : '') + money(Math.min(...prices));
  }

  function filter(subject) {
    if (!filters.has(subject)) subject = 'all';
    const home = subject === 'homeschool';
    document.querySelector('#cg-home').hidden = !home;
    document.querySelector('#cg-sundays').hidden = home;
    for (const [key, button] of filters) {
      button.classList.toggle('is-active', key === subject);
      button.setAttribute('aria-pressed', key === subject);
    }
    for (const card of cards) {
      card.hidden = (subject !== 'all' && card.dataset.subject !== subject) || !rows(card).length;
    }
    const titles = {coding: 'Minecraft coding', math: 'Competition math', robotics: 'Robotics & electronics', printing: '3D printing'};
    document.querySelector('#cg-heading').textContent = (titles[subject] || 'Sunday classes') + ' · Spring 2027';
    document.querySelector('#cg-empty').hidden = cards.some(c => !c.hidden);
  }

  for (const [key, button] of filters) {
    button.addEventListener('click', () => {
      const next = new URL(location.href);
      if (key === 'all') next.searchParams.delete('subject');
      else next.searchParams.set('subject', key);
      next.hash = 'classes-list';
      history.replaceState(history.state, '', next);
      filter(key);
    });
  }

  // Pass an explicit date choice to the native store. Never set a price or
  // submit a cart here. A changed or missing option stays under parent control.
  const normalize = text => text.toLowerCase().replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[a-z]{3,}/g, word => word.slice(0, 3))
    .replace(/[\s,]+/g, ' ').trim();
  let requested = null;
  let returning = null;
  list.addEventListener('click', event => {
    const link = event.target.closest('[data-course] a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    returning = link.closest('[data-course]');
    requested = link.dataset.start ? link : null;
  });

  function showCourse(card) {
    const choices = rows(card);
    const target = choices.includes(requested) ? requested : null;
    requested = null;
    const heading = document.createElement('strong');
    heading.textContent = card.querySelector('h3').textContent;
    const info = document.createElement('p');
    info.textContent = card.querySelector('p').textContent + ' · ' + card.querySelector('strong').textContent;
    summary.replaceChildren(heading, info);
    for (const row of choices) {
      const line = document.createElement('div');
      const price = document.createElement('b');
      price.textContent = money(row.dataset.cents);
      line.append(row.dataset.dates, price);
      summary.append(line);
    }
    summary.hidden = false;
    if (!target) return;
    const hint = document.createElement('p');
    hint.textContent = 'Choose ' + target.dataset.dates + ' below for the ' + money(target.dataset.cents) + ' session.';
    summary.append(hint);
    // Wait for this product, even when navigating between products with
    // identical session labels. Only choose an exact, available match once.
    const product = '.ec-store__product-page--' + card.dataset.course;
    function useSelection() {
      for (const select of widget.querySelectorAll(product + ' select')) {
        const option = [...select.options].find(item => normalize(item.text) === normalize(target.dataset.dates));
        if (!option || option.disabled || select.disabled) continue;
        pending.disconnect();
        hint.remove();
        if (!option.selected) {
          select.value = option.value;
          select.dispatchEvent(new Event('change', {bubbles: true}));
        }
        return;
      }
    }
    // Ecwid sometimes reuses the existing form without a page-loaded event.
    pending = new MutationObserver(useSelection);
    pending.observe(widget, {childList: true, subtree: true});
    useSelection();
  }

  let pending;
  function route() {
    const hash = location.hash;
    const active = hash.startsWith('#!/');
    list.hidden = active;
    store.hidden = !active;
    summary.hidden = true;
    pending?.disconnect();
    if (active) {
      const id = hash.match(/(?:\/p\/|\/product\/id=)(\d+)/)?.[1];
      const card = cards.find(el => el.dataset.course === id);
      if (card) showCourse(card);
      return;
    }
    const home = /^#january-(tuesdays|wednesdays)$/.test(hash);
    filter(home ? 'homeschool' : new URL(location.href).searchParams.get('subject'));
    if (returning && !returning.hidden) {
      returning.scrollIntoView({block: 'nearest'});
      returning.querySelector('h3 a').focus({preventScroll: true});
      returning = null;
    } else if (home) {
      document.getElementById(hash.slice(1)).scrollIntoView();
    }
  }
  window.addEventListener('hashchange', route);
  route();

  window.ecwidMessages = window.ecwidMessages || {};
  window.ecwidMessages['BuyNow.buy_now'] = 'Enroll';
  window.ecwidMessages['ProductBrowser.ModernButton.buy_now'] = 'Enroll';
  const loading = document.querySelector('#cg-loading');
  const ready = new MutationObserver(() => {
    if (widget.querySelector('.ec-store')) {
      loading.hidden = true;
      ready.disconnect();
    }
  });
  ready.observe(widget, {childList: true, subtree: true});
})();
