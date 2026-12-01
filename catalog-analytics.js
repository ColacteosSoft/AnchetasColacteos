(() => {
  'use strict';
  if (location.protocol === 'file:') return;

  const endpoint = window.COLACTEOS_CATALOG_CONFIG?.metricsEndpoint;
  if (!endpoint) return;
  const createId = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  function savedId(storageName, key) {
    try {
      const storage = window[storageName];
      let id = storage.getItem(key);
      if (!id) {
        id = createId();
        storage.setItem(key, id);
      }
      return id;
    } catch (_) {
      return createId();
    }
  }
  const visitor = savedId('localStorage', 'colacteos_catalog_visitor');
  const session = savedId('sessionStorage', 'colacteos_catalog_session');

  function track(event, page = 0, target = '') {
    fetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, visitor, session, page, target }),
    }).catch(() => {});
  }

  let previousState = '';
  function pageState() {
    if (matchMedia('(max-width:760px)').matches) {
      const current = document.querySelectorAll('.mobile-leaf.flipped').length;
      return { key: `m${current}`, pages: current ? [current] : [] };
    }
    const spread = document.querySelectorAll('.sheet.flipped').length;
    return { key: `d${spread}`, pages: [[1], [2, 3], [4, 5], [6, 7]][spread] || [] };
  }
  function recordVisiblePages() {
    const state = pageState();
    if (state.key === previousState) return;
    previousState = state.key;
    state.pages.forEach(number => track('page_view', number));
  }

  track('view');
  recordVisiblePages();
  const observer = new MutationObserver(recordVisiblePages);
  document.querySelectorAll('.sheet, .mobile-leaf').forEach(leaf => {
    observer.observe(leaf, { attributes: true, attributeFilter: ['class'] });
  });
  const media = matchMedia('(max-width:760px)');
  if (media.addEventListener) media.addEventListener('change', recordVisiblePages);
  else media.addListener(recordVisiblePages);

  document.getElementById('contactBtn').addEventListener('click', () => track('contact_open'));
  document.querySelectorAll('.contact-action').forEach(link => {
    link.addEventListener('click', () => {
      const target = link.dataset.contactPhone || '';
      track(link.classList.contains('whatsapp') ? 'whatsapp_click' : 'call_click', 0, target);
    });
  });
  document.getElementById('downloadBtn').addEventListener('click', () => {
    const current = media.matches ? document.querySelectorAll('.mobile-leaf.flipped').length : [1, 3, 5, 7][document.querySelectorAll('.sheet.flipped').length];
    if (current) track('download_click', current);
  });
  document.getElementById('shareBtn').addEventListener('click', () => track('share_click'));
})();
