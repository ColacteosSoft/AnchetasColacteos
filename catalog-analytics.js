(() => {
  'use strict';
  if (location.protocol === 'file:') return;

  const config = window.COLACTEOS_CATALOG_CONFIG?.supabase;
  if (!config) return;

  const endpoint = new URL('/rest/v1/catalog_events', config.url);
  const createId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const idPattern = /^[a-zA-Z0-9-]{8,64}$/;

  function savedId(storageName, key) {
    try {
      const storage = window[storageName];
      let id = storage.getItem(key);
      if (!idPattern.test(id || '')) {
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
    const request = {
      method: 'POST',
      credentials: 'omit',
      keepalive: true,
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ event_id: createId(), event, visitor, session, page, target }),
    };
    fetch(endpoint, request).then(
      response => { if (response.status >= 500) retry(); },
      retry,
    );
    function retry() {
      setTimeout(() => fetch(endpoint, request).catch(() => {}), 750);
    }
  }

  let visitRecorded = false;
  let visiblePages = [];
  function showPages(pages) {
    if (document.hidden) return;
    if (!visitRecorded) {
      visitRecorded = true;
      track('view');
    }
    for (const page of pages) {
      if (!visiblePages.includes(page)) track('page_view', page);
    }
    visiblePages = pages;
  }

  window.COLACTEOS_CATALOG_ANALYTICS = { track, showPages };
})();
