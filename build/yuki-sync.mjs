// Reads the edits saved from Yuki's locked page (yuki-edits.json, AES-GCM encrypted with YUKI_EDITS_KEY).
//   node build/yuki-sync.mjs pull [out.json]  -> prints {count, opIds, skipped, writes}: database writes for the Yuki's Budget artifact, in order.
//                                               An "update" for a document that doesn't exist yet should be sent as a "set" with the same data.
//   node build/yuki-sync.mjs ack <out.json>   -> removes the applied ops from yuki-edits.json (keeps any newer ones)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const file = path.join(root, 'yuki-edits.json');
const keyB64 = process.env.YUKI_EDITS_KEY;
if (!keyB64) { console.error('Set YUKI_EDITS_KEY.'); process.exit(1); }
const subtle = globalThis.crypto.subtle;
const key = await subtle.importKey('raw', Buffer.from(keyB64, 'base64'), 'AES-GCM', false, ['encrypt', 'decrypt']);

async function readOps() {
  if (!fs.existsSync(file)) return [];
  const box = JSON.parse(fs.readFileSync(file, 'utf8'));
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(box.iv, 'base64') }, key, Buffer.from(box.ct, 'base64'));
  const o = JSON.parse(Buffer.from(pt).toString('utf8'));
  return Array.isArray(o.ops) ? o.ops : [];
}
async function writeOps(ops) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, Buffer.from(JSON.stringify({ ops })));
  fs.writeFileSync(file, JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64'), ct: Buffer.from(ct).toString('base64') }));
}

// Only Yuki's own data: settings doc data/users/me/yuki and its five collections. Anything else is skipped.
const BASE = 'data/users/me/yuki';
const COLLS = ['shifts', 'cheques', 'bills', 'expenses', 'extras'];
const SETTINGS_OK = ['rate', 'rates', 'vacPct', 'deductPct', 'lagHalf', 'weekendEarly', 'accounts', 'rules', 'spendAcct', 'cardPaidOff', 'cards', 'cardBalance', 'savingsStart', 'savingsGoal', 'categories'];
const ID_OK = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
function merge(a, b) {
  const o = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? merge(o[k], v) : v;
  return o;
}
function collapse(ops) {
  const docs = new Map(), skipped = [];
  for (const op of ops) {
    const isSettings = op.coll === '';
    if (!['set', 'update', 'delete'].includes(op.type) || (!isSettings && !COLLS.includes(op.coll)) || (isSettings && op.type !== 'update')) { skipped.push(op.id); continue; }
    const collection = isSettings ? 'data/users/me' : BASE + '/' + op.coll, docId = isSettings ? 'yuki' : String(op.docId || '');
    if (!ID_OK.test(docId)) { skipped.push(op.id); continue; }
    let data = op.data && typeof op.data === 'object' ? JSON.parse(JSON.stringify(op.data)) : null;
    if (isSettings) data = Object.fromEntries(Object.entries(data || {}).filter(([k]) => SETTINGS_OK.includes(k)));
    const k = collection + '|' + docId, cur = docs.get(k);
    if (op.type === 'delete') { docs.set(k, { op: 'delete', collection, doc_id: docId }); continue; }
    if (op.type === 'set') { docs.set(k, { op: 'set', collection, doc_id: docId, data: data || {} }); continue; }
    if (cur && cur.op === 'delete') continue;
    if (cur) cur.data = merge(cur.data, data || {}); else docs.set(k, { op: 'update', collection, doc_id: docId, data: data || {} });
  }
  return { writes: [...docs.values()], skipped };
}

const cmd = process.argv[2];
if (cmd === 'pull') {
  const ops = await readOps();
  const { writes, skipped } = collapse(ops);
  const out = JSON.stringify({ count: ops.length, opIds: ops.map((o) => o.id), skipped, writes, ops: ops.map((o) => ({ id: o.id, at: o.at, type: o.type, coll: o.coll, docId: o.docId })) }, null, 1);
  if (process.argv[3]) fs.writeFileSync(process.argv[3], out);
  console.log(out);
} else if (cmd === 'ack') {
  const done = new Set(JSON.parse(fs.readFileSync(process.argv[3], 'utf8')).opIds || []);
  const left = (await readOps()).filter((o) => !done.has(o.id));
  await writeOps(left);
  console.log('Removed ' + done.size + ' applied edit(s); ' + left.length + ' newer edit(s) kept.');
} else {
  console.error('Usage: node build/yuki-sync.mjs pull [out.json] | ack <out.json>');
  process.exit(1);
}
