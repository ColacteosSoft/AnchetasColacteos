import assert from 'node:assert/strict';
import { POST } from '../api/catalog-event.js';

const oldUpstream = process.env.CATALOG_METRICS_UPSTREAM_URL;
const oldSupabaseUrl = process.env.SUPABASE_URL;
const oldSupabaseKey = process.env.SUPABASE_SECRET_KEY;
const oldFetch = globalThis.fetch;
const payload = { event: 'view', visitor: '12345678-abcd', session: '12345678-abcd', page: 0, target: '' };
const request = () => new Request('https://example.vercel.app/api/catalog-event', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
});
try {
  delete process.env.CATALOG_METRICS_UPSTREAM_URL;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
  assert.equal((await POST(request())).status, 503);
  process.env.SUPABASE_URL = 'https://project.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_only';
  globalThis.fetch = async (url, options) => {
    assert.equal(url.href, 'https://project.supabase.co/rest/v1/catalog_events');
    assert.equal(options.headers.apikey, 'sb_secret_test_only');
    assert.equal(options.headers.Prefer, 'return=minimal');
    assert.deepEqual(JSON.parse(options.body), payload);
    return new Response(null, { status: 201 });
  };
  assert.equal((await POST(request())).status, 204);
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
  process.env.CATALOG_METRICS_UPSTREAM_URL = 'https://example.org/wp-json/colacteos-catalogo/v1/event';
  const forwarded = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url.href, process.env.CATALOG_METRICS_UPSTREAM_URL);
    forwarded.push(JSON.parse(options.body));
    return new Response('{}', { status: 200 });
  };
  assert.equal((await POST(request())).status, 204);
  assert.deepEqual(forwarded[0], payload);
  const seventhPage = { ...payload, event: 'page_view', page: 7 };
  assert.equal((await POST(new Request('https://example.vercel.app/api/catalog-event', {
    method: 'POST', body: JSON.stringify(seventhPage),
  }))).status, 204);
  assert.deepEqual(forwarded[1], seventhPage);
  const invalid = { ...payload, event: 'something_else' };
  assert.equal((await POST(new Request('https://example.vercel.app/api/catalog-event', {
    method: 'POST', body: JSON.stringify(invalid),
  }))).status, 400);
  const tooHigh = { ...payload, event: 'page_view', page: 8 };
  assert.equal((await POST(new Request('https://example.vercel.app/api/catalog-event', {
    method: 'POST', body: JSON.stringify(tooHigh),
  }))).status, 400);
  console.log('Vercel event smoke test passed: disabled, validated, forwarded.');
} finally {
  if (oldUpstream === undefined) delete process.env.CATALOG_METRICS_UPSTREAM_URL;
  else process.env.CATALOG_METRICS_UPSTREAM_URL = oldUpstream;
  if (oldSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = oldSupabaseUrl;
  if (oldSupabaseKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
  else process.env.SUPABASE_SECRET_KEY = oldSupabaseKey;
  globalThis.fetch = oldFetch;
}
