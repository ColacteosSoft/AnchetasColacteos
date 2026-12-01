const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const output = path.resolve(root, 'public');
if (path.dirname(output) !== root || path.basename(output) !== 'public') {
  throw new Error('Invalid output directory');
}

const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'site-config.js'), 'utf8'), context);
const config = JSON.parse(JSON.stringify(context.window.COLACTEOS_CATALOG_CONFIG));
if (!config || !Array.isArray(config.pages) || config.pages.length !== 7 || !Array.isArray(config.contacts)) {
  throw new Error('site-config.js requires seven pages and a contacts list');
}

const upstream = process.env.CATALOG_METRICS_UPSTREAM_URL || '';
if (upstream && new URL(upstream).protocol !== 'https:') {
  throw new Error('CATALOG_METRICS_UPSTREAM_URL must be HTTPS');
}
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SECRET_KEY || '';
if (Boolean(supabaseUrl) !== Boolean(supabaseKey)) {
  throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must both be set');
}
if (supabaseUrl && new URL(supabaseUrl).protocol !== 'https:') {
  throw new Error('SUPABASE_URL must be HTTPS');
}
config.metricsEndpoint = (supabaseUrl || upstream) ? '/api/catalog-event' : '';

const required = [
  'index.html', 'catalog-analytics.js', 'music-player.js', 'music-embedded.js',
  'musica-navidad-original.wav', 'logo-colacteos.png',
  ...config.pages.flatMap(page => [page.image, page.download]),
];
const files = new Set([...required, ...fs.readdirSync(root).filter(name => /\.(?:otf|woff2?)$/i.test(name))]);
for (const file of files) {
  if (!/^[\w.-]+$/.test(file) || !fs.statSync(path.join(root, file)).isFile()) {
    throw new Error(`Invalid or missing asset: ${file}`);
  }
}
fs.mkdirSync(output, { recursive: true });
for (const existing of fs.readdirSync(output)) {
  if (!files.has(existing) && existing !== 'site-config.js') {
    const target = path.join(output, existing);
    if (!fs.statSync(target).isFile()) throw new Error(`Unexpected directory in public: ${existing}`);
    fs.unlinkSync(target);
  }
}
for (const file of files) fs.copyFileSync(path.join(root, file), path.join(output, file));
fs.writeFileSync(path.join(output, 'site-config.js'), `window.COLACTEOS_CATALOG_CONFIG = ${JSON.stringify(config)};\n`);
console.log(`Prepared ${files.size + 1} public files for Vercel${supabaseUrl ? ' with Supabase metrics' : upstream ? ' with legacy metrics' : ''}.`);
