#!/usr/bin/env node
// Makes and manages OnePieceIt Pro codes.
// The codes stay on this computer in private/pro-codes.csv, which git never uploads.
// The site only gets slow hashes of them, in public/pro-codes.json.
//
//   node tools/pro-codes.mjs new [count] [--days 30 | --until 2027-01-31 | --lifetime] [--note "for Aman"] [--no-push]
//   node tools/pro-codes.mjs list
//   node tools/pro-codes.mjs revoke OPI-XXXX-XXXX-XXXX [--no-push]
//   node tools/pro-codes.mjs link OPI-XXXX-XXXX-XXXX
import { execFileSync } from 'node:child_process';
import { randomInt, pbkdf2Sync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSV = join(ROOT, 'private', 'pro-codes.csv');
const LIST = join(ROOT, 'public', 'pro-codes.json');
const SALT = 'onepieceit-pro-v1'; // must match src/pro.ts
const ITERATIONS = 100000; // must match src/pro.ts
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SITE = 'https://onepieceit.vercel.app/';
const HEADER = 'code,hash,lasts,note,made,status';

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

// Same rules as normalizeCode in src/pro.ts.
function normalize(raw) {
  const s = String(raw)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  const body = s.length === 15 && s.startsWith('0P1') ? s.slice(3) : s;
  if (body.length !== 12 || [...body].some((ch) => !ALPHABET.includes(ch))) return null;
  return body;
}

const format = (body) => `OPI-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
const hashOf = (body) => pbkdf2Sync(body, SALT, ITERATIONS, 16, 'sha256').toString('hex');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function csvField(value) {
  const s = String(value ?? '').replace(/[\r\n]+/g, ' ');
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function readRows() {
  if (!existsSync(CSV)) return [];
  return readFileSync(CSV, 'utf8')
    .split(/\r?\n/)
    .slice(1)
    .filter((l) => l.trim())
    .map((l) => {
      const [code, hash, lasts, note, made, status] = parseCsvLine(l);
      return { code, hash, lasts, note, made, status };
    });
}

function writeRows(rows) {
  mkdirSync(dirname(CSV), { recursive: true });
  const lines = rows.map((r) => [r.code, r.hash, r.lasts, r.note, r.made, r.status].map(csvField).join(','));
  writeFileSync(CSV, `${HEADER}\n${lines.join('\n')}\n`);
}

function readList() {
  if (!existsSync(LIST)) return { v: 1, codes: [] };
  const data = JSON.parse(readFileSync(LIST, 'utf8'));
  if (!Array.isArray(data.codes)) fail('public/pro-codes.json is damaged: it has no "codes" list.');
  return data;
}

function writeList(list) {
  writeFileSync(LIST, `${JSON.stringify({ v: 1, codes: list.codes }, null, 1)}\n`);
}

// The private file must never reach GitHub.
function checkPrivateIsIgnored() {
  try {
    execFileSync('git', ['check-ignore', '-q', 'private/pro-codes.csv'], { cwd: ROOT });
  } catch {
    fail('Stopped: private/ is not in .gitignore, so the codes could be uploaded. Add a line "private/" to .gitignore first.');
  }
}

function publish(message) {
  try {
    execFileSync('git', ['add', 'public/pro-codes.json'], { cwd: ROOT, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', message, '--', 'public/pro-codes.json'], { cwd: ROOT, stdio: 'pipe' });
    execFileSync('git', ['push'], { cwd: ROOT, stdio: 'pipe' });
    console.log('Published. The site knows the new list in about a minute.');
  } catch (err) {
    const detail = String(err.stderr || err.message || err).trim().split('\n').pop();
    console.log(`Could not publish by itself (${detail}).`);
    console.log('Commit and push public/pro-codes.json yourself, or run this again.');
  }
}

function flag(args, name) {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
}

function cmdNew(args) {
  checkPrivateIsIgnored();
  const noPush = args.includes('--no-push');
  const lifetime = args.includes('--lifetime');
  const rest = args.filter((a) => a !== '--no-push' && a !== '--lifetime');
  const daysRaw = flag(rest, '--days');
  const until = flag(rest, '--until');
  const note = (flag(rest, '--note') ?? '').trim();
  const count = rest[0] ? Number(rest[0]) : 1;
  if (!Number.isInteger(count) || count < 1 || count > 100) fail('Count must be a whole number from 1 to 100.');

  let terms;
  let lasts;
  if (lifetime) {
    terms = {};
    lasts = 'forever';
  } else if (until) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until))) fail('--until needs a date like 2027-01-31.');
    if (until < today()) fail('That date has already passed.');
    terms = { until };
    lasts = `until ${until}`;
  } else {
    const days = daysRaw === undefined ? 30 : Number(daysRaw);
    if (!Number.isInteger(days) || days < 1 || days > 3650) fail('--days must be a whole number from 1 to 3650.');
    terms = { days };
    lasts = `${days} days from first use`;
  }

  const rows = readRows();
  const list = readList();
  const known = new Set([...rows.map((r) => r.hash), ...list.codes.map((c) => c.h)]);
  const made = [];
  while (made.length < count) {
    let body = '';
    for (let i = 0; i < 12; i++) body += ALPHABET[randomInt(ALPHABET.length)];
    const hash = hashOf(body);
    if (known.has(hash)) continue;
    known.add(hash);
    made.push(body);
    rows.push({ code: format(body), hash, lasts, note, made: today(), status: 'active' });
    list.codes.push({ h: hash, ...terms });
  }
  writeRows(rows);
  writeList(list);

  console.log(`\n${count === 1 ? 'New Pro code' : `${count} new Pro codes`} (${lasts}${note ? `, ${note}` : ''}):\n`);
  for (const body of made) console.log(`  ${format(body)}    ${SITE}#pro=${format(body)}`);
  console.log('\nSend the code or the link. Saved in private/pro-codes.csv (stays on this computer).\n');
  if (!noPush) publish(`Pro codes: ${count} added`);
}

function cmdList() {
  const rows = readRows();
  if (!rows.length) {
    console.log('No codes yet. Make one with: node tools/pro-codes.mjs new');
    return;
  }
  console.log('');
  for (const r of rows) console.log(`  ${r.code}  ${r.status.padEnd(8)} ${r.lasts.padEnd(26)} made ${r.made}  ${r.note}`);
  console.log('');
}

function cmdRevoke(args) {
  checkPrivateIsIgnored();
  const noPush = args.includes('--no-push');
  const body = normalize(args.find((a) => !a.startsWith('--')) ?? '');
  if (!body) fail('Give the code to take back, like: node tools/pro-codes.mjs revoke OPI-XXXX-XXXX-XXXX');
  const hash = hashOf(body);
  const list = readList();
  const before = list.codes.length;
  list.codes = list.codes.filter((c) => c.h !== hash);
  const rows = readRows();
  const row = rows.find((r) => r.hash === hash);
  if (row) row.status = 'revoked';
  if (before === list.codes.length && !row) fail('That code is not in your list.');
  writeRows(rows);
  writeList(list);
  console.log(`\n${format(body)} is taken back. It stops working the next time someone opens the site.\n`);
  if (!noPush) publish('Pro codes: 1 taken back');
}

function cmdLink(args) {
  const body = normalize(args[0] ?? '');
  if (!body) fail('Give a code, like: node tools/pro-codes.mjs link OPI-XXXX-XXXX-XXXX');
  console.log(`${SITE}#pro=${format(body)}`);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'new') cmdNew(args);
else if (command === 'list') cmdList();
else if (command === 'revoke') cmdRevoke(args);
else if (command === 'link') cmdLink(args);
else {
  console.log(`OnePieceIt Pro codes

  node tools/pro-codes.mjs new [count] [--days 30 | --until 2027-01-31 | --lifetime] [--note "for Aman"]
  node tools/pro-codes.mjs list
  node tools/pro-codes.mjs revoke OPI-XXXX-XXXX-XXXX
  node tools/pro-codes.mjs link OPI-XXXX-XXXX-XXXX

New codes last 30 days from first use unless you say otherwise.
Add --no-push to skip uploading the updated list.`);
}
