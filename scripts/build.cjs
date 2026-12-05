const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildSync } = require('esbuild');

const root = path.resolve(__dirname, '..');
const output = path.resolve(root, 'public');
if (path.dirname(output) !== root || path.basename(output) !== 'public') {
  throw new Error('Invalid output directory');
}

const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'site-config.js'), 'utf8'), context);
const config = JSON.parse(JSON.stringify(context.window.COLACTEOS_CATALOG_CONFIG));
if (!config || !Array.isArray(config.pages) || config.pages.length !== 5 || !Array.isArray(config.contacts)) {
  throw new Error('site-config.js requires five pages and a contacts list');
}

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
if (process.env.VERCEL || supabaseUrl || anonKey) {
  if (!supabaseUrl || !anonKey) {
    throw new Error('Configura SUPABASE_URL y SUPABASE_ANON_KEY en Vercel.');
  }
  const url = URL.parse(supabaseUrl);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SUPABASE_URL debe ser la URL HTTPS del proyecto Supabase.');
  }
  let role;
  if (/^[\w-]+\.[\w-]+\.[\w-]+$/.test(anonKey)) {
    try {
      role = JSON.parse(Buffer.from(anonKey.split('.')[1], 'base64url').toString('utf8')).role;
    } catch (_) {}
  }
  if (role !== 'anon') {
    throw new Error('SUPABASE_ANON_KEY debe ser la clave pública anon de Supabase.');
  }
  config.supabase = { url: url.origin, anonKey };
}

const files = [
  'index.html', 'admin.html', 'admin.css', 'catalog-analytics.js', 'music-player.js',
  'musica-navidad-original.wav', 'logo-colacteos.png',
  'Anchetas_Colacteos.pdf',
  'Graviola-Soft-Book.otf', 'Graviola-Soft-Bold.otf',
  'Graviola-Soft-Bold-Italic.otf', 'Graviola-Soft-Black.otf',
  ...config.pages.flatMap(page => [page.image, page.download]),
];
for (const file of files) {
  if (!/^[\w.-]+$/.test(file) || !fs.statSync(path.join(root, file)).isFile()) {
    throw new Error(`Invalid or missing asset: ${file}`);
  }
}
fs.mkdirSync(output, { recursive: true });
const outputFiles = new Set([...files, 'site-config.js', 'admin.js']);
for (const existing of fs.readdirSync(output)) {
  if (!outputFiles.has(existing)) {
    const target = path.join(output, existing);
    if (!fs.statSync(target).isFile()) throw new Error(`Unexpected directory in public: ${existing}`);
    fs.unlinkSync(target);
  }
}
for (const file of files) fs.copyFileSync(path.join(root, file), path.join(output, file));
fs.writeFileSync(path.join(output, 'site-config.js'), `window.COLACTEOS_CATALOG_CONFIG = ${JSON.stringify(config)};\n`);
buildSync({
  entryPoints: [path.join(root, 'admin.js')],
  outfile: path.join(output, 'admin.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
});
console.log(`Compilación lista para Vercel (${outputFiles.size} archivos públicos).`);
