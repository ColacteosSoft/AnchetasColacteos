const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function emitter(phone = '', whatsapp = false) {
  const listeners = {};
  return {
    listeners,
    addEventListener(name, callback) { listeners[name] = callback; },
    dataset: { contactPhone: phone },
    classList: { contains(name) { return name === 'whatsapp' && whatsapp; } },
    fire(name) { listeners[name](); },
  };
}

const sheets = Array.from({ length: 4 }, () => ({ flipped: false }));
const leaves = Array.from({ length: 8 }, () => ({ flipped: false }));
const elements = {
  contactBtn: emitter(),
  downloadBtn: emitter(),
  shareBtn: emitter(),
};
const call = emitter('573177816234');
const whatsapp = emitter('573177816234', true);
const events = [];
let changed;
const media = { matches: false, addEventListener() {} };
function storage() {
  const data = new Map();
  return { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
}
const context = {
  location: { protocol: 'https:', origin: 'https://colacteos.com' },
  window: { localStorage: storage(), sessionStorage: storage(), COLACTEOS_CATALOG_CONFIG: { metricsEndpoint: '/api/catalog-event' } },
  globalThis: { crypto: { randomUUID: () => '12345678-abcd' } },
  crypto: { randomUUID: () => '12345678-abcd' },
  matchMedia: () => media,
  MutationObserver: class { constructor(callback) { changed = callback; } observe() {} },
  document: {
    getElementById: id => elements[id],
    querySelectorAll(selector) {
      if (selector === '.sheet, .mobile-leaf') return [...sheets, ...leaves];
      if (selector === '.sheet.flipped') return sheets.filter(item => item.flipped);
      if (selector === '.mobile-leaf.flipped') return leaves.filter(item => item.flipped);
      if (selector === '.contact-action') return [call, whatsapp];
      throw new Error(`Unexpected selector: ${selector}`);
    },
  },
  fetch(url, options) {
    assert.equal(url, '/api/catalog-event');
    events.push(JSON.parse(options.body));
    return Promise.resolve({ ok: true });
  },
};
vm.runInNewContext(fs.readFileSync('catalog-analytics.js', 'utf8'), context);
assert.deepEqual(events.map(item => [item.event, item.page]), [['view', 0], ['page_view', 1]]);

elements.contactBtn.fire('click');
call.fire('click');
whatsapp.fire('click');
elements.downloadBtn.fire('click');
elements.shareBtn.fire('click');
assert.deepEqual(events.slice(2).map(item => item.event), ['contact_open', 'call_click', 'whatsapp_click', 'download_click', 'share_click']);
assert.equal(events[3].target, '573177816234');
assert.equal(events[4].target, '573177816234');
assert.equal(events[5].page, 1);

sheets[0].flipped = true;
changed();
assert.deepEqual(events.slice(-2).map(item => [item.event, item.page]), [['page_view', 2], ['page_view', 3]]);
for (let i = 1; i < 3; i++) sheets[i].flipped = true;
changed();
assert.deepEqual(events.slice(-2).map(item => [item.event, item.page]), [['page_view', 6], ['page_view', 7]]);
console.log('Analytics smoke test passed: visits, visible pages and contact actions.');
