const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync('catalog-analytics.js', 'utf8');
const key = 'test-anonymous-key';
function storage() {
  const data = new Map();
  return { getItem: id => data.get(id), setItem: (id, value) => data.set(id, value) };
}

function openCatalog(localStorage = storage(), sessionStorage = storage(), search = '') {
  const calls = [];
  const timers = [];
  let nextId = 0;
  const window = {
    localStorage,
    sessionStorage,
    COLACTEOS_CATALOG_CONFIG: { supabase: { url: 'https://project.supabase.co', anonKey: key } },
  };
  const document = { hidden: false };
  const context = {
    URL,
    URLSearchParams,
    location: { protocol: 'https:', search },
    window,
    document,
    crypto: { randomUUID: () => `example-id-${++nextId}` },
    setTimeout: callback => timers.push(callback),
    fetch(url, options) {
      assert.equal(url.href, 'https://project.supabase.co/rest/v1/catalog_events');
      assert.equal(options.keepalive, true);
      assert.equal(options.headers.apikey, key);
      assert.equal(options.headers.Authorization, `Bearer ${key}`);
      assert.equal(options.headers.Prefer, 'return=minimal');
      calls.push(JSON.parse(options.body));
      return Promise.resolve({ status: context.responseStatus, json: async () => context.responseError });
    },
    responseStatus: 201,
  };
  vm.runInNewContext(script, context);
  return { ...window.COLACTEOS_CATALOG_ANALYTICS, calls, document, timers, context };
}

test('registra la visita y las páginas nuevas, incluida la navegación por la portada móvil', () => {
  const { showPages, calls, document } = openCatalog();
  document.hidden = true;
  showPages([1]);
  assert.deepEqual(calls, []);

  document.hidden = false;
  showPages([]);
  showPages([1]);
  showPages([1]);
  showPages([2, 3]);
  showPages([2]);
  showPages([4, 5]);
  showPages([6, 7]);
  assert.deepEqual(calls.map(({ event, page }) => [event, page]), [
    ['view', 0], ['page_view', 1], ['page_view', 2], ['page_view', 3],
    ['page_view', 4], ['page_view', 5], ['page_view', 6], ['page_view', 7],
  ]);
  assert.equal(new Set(calls.map(({ event_id }) => event_id)).size, calls.length);
});

test('mantiene los identificadores de visita y sesión al recargar y reintenta con el mismo evento', async () => {
  const local = storage();
  const session = storage();
  const original = openCatalog(local, session);
  original.showPages([]);

  const reload = openCatalog(local, session);
  reload.context.responseStatus = 503;
  reload.track('whatsapp_click', 0, '573177816234');
  await new Promise(setImmediate);
  assert.equal(reload.timers.length, 1);
  reload.context.responseStatus = 201;
  reload.timers[0]();

  const [{ visitor, session: sessionId }] = original.calls;
  assert.deepEqual(reload.calls[0], {
    event_id: reload.calls[0].event_id, event: 'whatsapp_click',
    visitor, session: sessionId, page: 0, target: '573177816234',
  });
  assert.deepEqual(reload.calls[1], reload.calls[0]);
});

test('atribuye visitas y acciones a las etiquetas válidas del enlace', () => {
  const search = '?utm_source=%20whatsapp%20&utm_medium=mensaje&utm_campaign=Navidad&'
    + 'utm_content=creativo%001&utm_term=' + 'á'.repeat(121) + '&other_param=1';
  const { showPages, track, calls } = openCatalog(storage(), storage(), search);
  showPages([1]);
  track('whatsapp_click', 0, '573177816234');

  const expected = {
    utm_source: 'whatsapp', utm_medium: 'mensaje', utm_campaign: 'Navidad',
    utm_content: 'creativo1', utm_term: 'á'.repeat(120),
  };
  assert.deepEqual(calls.map(({ event_id, event, visitor, session, page, target, ...utm }) => utm), [
    expected, expected, expected,
  ]);
});

test('conserva las métricas generales si Supabase aún usa el esquema anterior', async () => {
  const { track, calls, context } = openCatalog(storage(), storage(), '?utm_source=facebook');
  context.responseStatus = 400;
  context.responseError = {
    code: 'PGRST204',
    message: "Could not find the 'utm_source' column of 'catalog_events' in the schema cache",
  };
  track('view');
  await new Promise(setImmediate);
  assert.equal(calls.length, 2);
  const { utm_source, ...originalEvent } = calls[0];
  assert.equal(utm_source, 'facebook');
  assert.deepEqual(calls[1], originalEvent);
  context.responseStatus = 201;
  track('page_view', 1);
  assert.equal('utm_source' in calls[2], false);
});
