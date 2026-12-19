// Checks a lumina-gallery index.json: node scripts/check-gallery.js <path-to-index.json>
// Prints one line per problem; exit 1 on any.
const fs = require('fs');
const path = require('path');

const { parseGalleryEntry } = require('../src/main/scene');

const PREVIEW_BASE = 'https://raw.githubusercontent.com/chrisdfennell/lumina-gallery/main/previews/';
const MIN_ENTRIES = 30;
const MAX_PREVIEW_BYTES = 60 * 1024;

const file = process.argv[2];
if (!file) { console.error('usage: node check-gallery.js <path-to-index.json>'); process.exit(1); }
const dir = path.dirname(path.resolve(file));

const problems = [];
let index;
try { index = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) {
  console.log(`cannot read ${file}: ${err.message}`);
  process.exit(1);
}
const entries = Array.isArray(index.entries) ? index.entries : [];
if (index.lumina !== 'gallery') problems.push('index: "lumina" must be "gallery"');
if (entries.length < MIN_ENTRIES) problems.push(`${entries.length} entries, need ${MIN_ENTRIES}`);

entries.forEach((raw, i) => {
  const label = `#${i + 1} ${JSON.stringify((raw && raw.name) || '')}`;
  const e = parseGalleryEntry(raw);
  if (!e) { problems.push(`${label}: not a valid entry (parseGalleryEntry rejected it)`); return; }
  if (!e.category) problems.push(`${label}: missing or unknown category`);
  if (e.item.type === 'youtube' && !(e.credit && e.credit.license === 'CC BY')) {
    problems.push(`${label}: youtube item needs credit { name, url (https), license: 'CC BY' }`);
  } else if (e.item.type === 'youtube' && !e.credit.url.includes(e.item.videoId)) {
    problems.push(`${label}: credit url must link the video (${e.item.videoId})`);
  }
  // No still for these: a visualizer is blank without live audio, an online source would re-host a photo.
  if (!raw.preview && (e.item.type === 'viz' || e.item.type === 'online')) return;
  if (!raw.preview) { problems.push(`${label}: missing preview`); return; }
  if (!String(raw.preview).startsWith(PREVIEW_BASE)) { problems.push(`${label}: preview must start with ${PREVIEW_BASE}`); return; }
  let local;
  try { local = path.join(dir, 'previews', decodeURIComponent(raw.preview.slice(PREVIEW_BASE.length))); } catch {
    problems.push(`${label}: preview URL is not valid`); return;
  }
  if (!fs.existsSync(local)) problems.push(`${label}: preview file missing: ${path.relative(dir, local)}`);
  else if (fs.statSync(local).size > MAX_PREVIEW_BYTES) problems.push(`${label}: preview over 60 KB`);
});

for (const p of problems) console.log(p);
console.log(problems.length ? `${problems.length} problem(s)` : `ok: ${entries.length} entries`);
process.exit(problems.length ? 1 : 0);
