import { createClient } from '@supabase/supabase-js';

const catalog = window.COLACTEOS_CATALOG_CONFIG;
const config = catalog?.supabase;
const byId = id => document.getElementById(id);
const message = byId('message');

function tell(text, isError = false) {
  message.textContent = text;
  message.dataset.error = String(isError);
}

if (config) {
  start();
} else {
  tell('La conexión con Supabase aún no está configurada.', true);
}

function start() {
  let storage;
  try { storage = window.sessionStorage; } catch (_) {}
  const client = createClient(config.url, config.anonKey, {
    auth: { storage, persistSession: Boolean(storage), detectSessionInUrl: false },
  });
  const login = byId('login');
  const loginButton = byId('sign-in');
  const account = byId('account');
  const logoutButton = byId('logout');
  const dashboard = byId('dashboard');
  const report = byId('report');
  const dateFields = byId('date-fields');
  const from = byId('from');
  const to = byId('to');
  const totals = [...report.querySelectorAll('dd[id]')];
  const number = new Intl.NumberFormat('es-CO');
  const shortDate = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'UTC' });
  const phones = new Map(catalog.contacts.map(({ phone, label }) => [phone, label]));
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format();
  const firstDay = new Date(today);
  firstDay.setUTCDate(firstDay.getUTCDate() - 6);
  from.value = firstDay.toISOString().slice(0, 10);
  to.value = today;
  from.max = to.max = today;

  let userId;
  let requestId = 0;

  function table(id, rows) {
    const fragment = document.createDocumentFragment();
    for (const [label, ...values] of rows) {
      const row = document.createElement('tr');
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = label;
      row.append(heading);
      for (const value of values) {
        row.insertCell().textContent = typeof value === 'number' ? number.format(value) : value;
      }
      fragment.append(row);
    }
    byId(id).replaceChildren(fragment);
  }

  function renderCampaigns(campaigns) {
    const message = byId('campaigns-message');
    const rows = (campaigns ?? []).map(campaign => {
      const { utm_campaign, utm_source, utm_medium, utm_content, utm_term } = campaign;
      const hasTag = utm_campaign || utm_source || utm_medium || utm_content || utm_term;
      return [
        hasTag ? utm_campaign || '—' : 'Sin UTM',
        utm_source || '—', utm_medium || '—', utm_content || '—', utm_term || '—',
        campaign.visits, campaign.calls, campaign.whatsapp, campaign.downloads,
      ];
    });
    table('campaigns', rows);
    byId('campaigns-table').hidden = rows.length === 0;
    message.hidden = rows.length > 0;
    message.textContent = campaigns
      ? 'Sin actividad de campañas en el periodo.'
      : 'Aplica la actualización SQL en Supabase para activar este informe.';
  }

  function render(data) {
    for (const field of totals) field.textContent = number.format(data.totals[field.id]);
    renderCampaigns(data.campaigns);
    table('daily', data.daily.map(day => [
      shortDate.format(new Date(day.day)), day.visits, day.page_views, day.calls, day.whatsapp,
    ]));
    table('pages', data.pages.map(page => [`Página ${page.page}`, page.views, page.downloads]));
    const contacts = new Map([...phones.keys()].map(phone => [phone, { calls: 0, whatsapp: 0 }]));
    for (const contact of data.contacts) contacts.set(contact.target, contact);
    table('contacts', [...contacts].map(([phone, counts]) => [
      phones.get(phone) || `+${phone}`, counts.calls, counts.whatsapp,
    ]));
  }

  async function loadReport() {
    const currentRequest = ++requestId;
    dateFields.disabled = true;
    report.hidden = true;
    tell('Cargando métricas…');
    const { data, error, status } = await client.rpc('catalog_metrics', {
      p_from: from.value,
      p_to: to.value,
    });
    if (currentRequest !== requestId) return;
    dateFields.disabled = false;

    if (error?.code === '42501' || status === 401 || status === 403) {
      dashboard.hidden = true;
      tell('Tu sesión no tiene acceso al panel. Verifica que tu cuenta esté autorizada.', true);
      return;
    }
    dashboard.hidden = false;
    if (error) {
      tell('No se pudieron cargar las métricas. Intenta actualizar el informe.', true);
      return;
    }
    render(data);
    report.hidden = false;
    tell('');
  }

  function updateSession(session) {
    const nextUserId = session?.user.id ?? null;
    if (nextUserId === userId) return;
    userId = nextUserId;
    requestId++;
    dashboard.hidden = report.hidden = true;
    for (const field of totals) field.textContent = '';
    for (const id of ['campaigns', 'daily', 'pages', 'contacts']) byId(id).replaceChildren();
    byId('account-email').textContent = session?.user.email ?? '';
    account.hidden = !userId;
    login.hidden = Boolean(userId);
    if (userId) void loadReport();
    else tell('');
  }

  client.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => updateSession(session), 0);
  });

  login.addEventListener('submit', async event => {
    event.preventDefault();
    loginButton.disabled = true;
    tell('Validando el acceso…');
    const password = byId('password');
    const credentials = { email: byId('email').value.trim(), password: password.value };
    password.value = '';
    const { error } = await client.auth.signInWithPassword(credentials);
    loginButton.disabled = false;
    if (error) {
      tell('No se pudo iniciar sesión. Verifica tus datos e inténtalo de nuevo.', true);
      password.focus();
    }
  });

  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;
    const { error } = await client.auth.signOut({ scope: 'local' });
    logoutButton.disabled = false;
    if (error) tell('No se pudo cerrar la sesión. Intenta de nuevo.', true);
  });

  byId('filters').addEventListener('submit', event => {
    event.preventDefault();
    if (from.value > to.value || (Date.parse(to.value) - Date.parse(from.value)) / 86400000 > 365) {
      report.hidden = true;
      tell('Elige un periodo válido de hasta 366 días.', true);
      return;
    }
    void loadReport();
  });
}
