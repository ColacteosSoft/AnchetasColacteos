const allowedEvents = new Set(['view', 'page_view', 'contact_open', 'call_click', 'whatsapp_click', 'download_click', 'share_click']);

export async function POST(request) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SECRET_KEY;
  const upstream = process.env.CATALOG_METRICS_UPSTREAM_URL;
  if ((!supabaseUrl || !supabaseKey) && !upstream) return new Response(null, { status: 503 });
  let destination;
  try {
    destination = supabaseUrl && supabaseKey
      ? new URL('/rest/v1/catalog_events', supabaseUrl)
      : new URL(upstream);
    if (destination.protocol !== 'https:') throw new Error('HTTPS required');
  } catch (_) {
    return new Response(null, { status: 503 });
  }
  let data;
  try {
    if (Number(request.headers.get('content-length') || 0) > 2048) return new Response(null, { status: 413 });
    data = await request.json();
    if (JSON.stringify(data).length > 2048) return new Response(null, { status: 413 });
  } catch (_) {
    return new Response(null, { status: 400 });
  }
  if (!data || !allowedEvents.has(data.event) || !/^[a-zA-Z0-9-]{8,64}$/.test(data.visitor) || !/^[a-zA-Z0-9-]{8,64}$/.test(data.session) || !Number.isInteger(data.page) || data.page < 0 || data.page > 7 || !/^(?:|\d{10,15})$/.test(data.target)) {
    return new Response(null, { status: 400 });
  }
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (supabaseUrl && supabaseKey) {
      headers.apikey = supabaseKey;
      headers.Prefer = 'return=minimal';
    }
    const response = await fetch(destination, {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(5000),
    });
    return new Response(null, { status: response.ok ? 204 : 502 });
  } catch (_) {
    return new Response(null, { status: 502 });
  }
}
