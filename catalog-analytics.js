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

  const query = new URLSearchParams(location.search);
  const campaign = {};
  for (const field of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const value = query.get(field)?.replace(/\p{Cc}/gu, '').trim();
    if (value) campaign[field] = Array.from(value).slice(0, 120).join('');
  }
  let sendCampaign = Object.keys(campaign).length > 0;

  async function submit(data) {
    const tagged = sendCampaign;
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      keepalive: true,
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(tagged ? { ...data, ...campaign } : data),
    });
    if (tagged && response.status === 400) {
      const error = await response.json().catch(() => null);
      if (error?.code === 'PGRST204' && /'utm_/.test(error.message)) {
        sendCampaign = false;
        return submit(data);
      }
    }
    return response;
  }

  function track(event, page = 0, target = '') {
    const data = { event_id: createId(), event, visitor, session, page, target };
    submit(data).then(
      response => { if (response.status >= 500) retry(); },
      retry,
    );
    function retry() {
      setTimeout(() => submit(data).catch(() => {}), 750);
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
