// Builds the password-locked copy of Yuki's Budget (yuki/index.html) from the app source and an export of its data.
// Usage: YUKI_PASSWORD=... YUKI_EDITS_KEY=... YUKI_SALT=... node build/yuki-build.mjs <export-dir> [--force]
//   <export-dir> holds data/users/me/yuki.json and data/users/me/yuki/{shifts,cheques,bills,expenses,extras}/*.json
//   (ArtifactData with out_dir on the Yuki's Budget artifact writes exactly this layout).
//   The page source is yuki/src/app.html (the artifact's HTML; a host skeleton around it is stripped).
// Skips the rebuild (prints "No change") when the source and data are the same as the last build, unless --force.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dir = process.argv[2];
const force = process.argv.includes('--force');
if (!dir) { console.error('Pass the export folder.'); process.exit(1); }
for (const k of ['YUKI_PASSWORD', 'YUKI_EDITS_KEY', 'YUKI_SALT']) if (!process.env[k]) { console.error('Set ' + k + '.'); process.exit(1); }
if (!/^[0-9a-f]{32}$/.test(process.env.YUKI_SALT)) { console.error('YUKI_SALT must be 32 hex characters.'); process.exit(1); }

const me = path.join(path.resolve(dir), 'data/users/me');
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const COLLS = ['shifts', 'cheques', 'bills', 'expenses', 'extras'];
function coll(name) {
  const d = path.join(me, 'yuki', name);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const j = readJson(path.join(d, f));
    // ArtifactData exports may wrap a document as {id, data, version}; keep just its fields.
    const data = j && typeof j === 'object' && j.data && typeof j.data === 'object' && 'version' in j ? j.data : j;
    return { ...data, id: f.slice(0, -5) };
  });
}
const settingsFile = path.join(me, 'yuki.json');
if (!fs.existsSync(settingsFile)) { console.error('No settings in the export; refusing to publish an empty page.'); process.exit(1); }
let settings = readJson(settingsFile);
if (settings && settings.data && 'version' in settings) settings = settings.data;
const data = Object.fromEntries(COLLS.map((c) => [c, coll(c)]));

let src = fs.readFileSync(path.join(root, 'yuki/src/app.html'), 'utf8');
const bodyAt = src.indexOf('<body>');
if (src.startsWith('<!doctype') && bodyAt >= 0) src = src.slice(bodyAt + 6).replace(/<\/body><\/html>\s*$/, '');
if (!src.includes('<!--SNAPSHOT-->')) { console.error('yuki/src/app.html is missing the <!--SNAPSHOT--> marker.'); process.exit(1); }

// Fingerprint of source + data, keyed so it reveals nothing about the data.
const hashFile = path.join(root, 'yuki/.build-hash');
const hash = crypto.createHmac('sha256', process.env.YUKI_EDITS_KEY).update(JSON.stringify({ src, settings, data })).digest('hex');
if (!force && fs.existsSync(hashFile) && fs.readFileSync(hashFile, 'utf8').trim() === hash && fs.existsSync(path.join(root, 'yuki/index.html'))) {
  console.log('No change: Yuki\'s locked page is already up to date.');
  process.exit(0);
}

const snap = { builtAt: new Date().toISOString(), settings, ...data,
  sync: { repo: process.env.SITE_REPO || 'Travis-bug/safewalk-pay', branch: 'main', path: 'yuki-edits.json', key: process.env.YUKI_EDITS_KEY } };
const json = JSON.stringify(snap).replace(/</g, '\\u003c');
const body = src.replace('<!--SNAPSHOT-->', '<script>window.YUKI_SNAPSHOT=' + json + ';</script>');
const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
  '<style>:root{box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' +
  body + '</body></html>';

const tmp = path.join(root, '.build-tmp');
const out = path.join(root, 'yuki');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp);
fs.writeFileSync(path.join(tmp, 'index.html'), html);
try {
  execFileSync('npx', ['-y', 'staticrypt@3.5.4', path.join(tmp, 'index.html'), '-d', out, '--salt', process.env.YUKI_SALT, '--short', '--remember', '30',
    '--template-title', 'Yuki\'s Budget', '--template-instructions', 'Enter your password to see your budget.',
    '--template-button', 'Open', '--template-placeholder', 'Password', '--template-remember', 'Remember me for 30 days',
    '--template-error', 'That password didn’t work.', '--template-color-primary', '#d6127e', '--template-color-secondary', '#bfe3ee'],
    { cwd: tmp, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, STATICRYPT_PASSWORD: process.env.YUKI_PASSWORD } });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
fs.writeFileSync(hashFile, hash + '\n');
console.log('Built yuki/index.html: ' + COLLS.map((c) => data[c].length + ' ' + c).join(', ') + '.');
