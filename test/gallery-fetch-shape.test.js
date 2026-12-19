const test = require('node:test');
const assert = require('node:assert/strict');
const { galleryEntries, sanitizeItem } = require('../src/main/scene');
// lumina-gallery main:index.json as of 2026-12-19 (9 old-format entries).
const live = require('./fixtures/gallery-index-main.json');

// gallery:fetch's mapping before scenes, kept here to prove old entries are unchanged.
function legacy(e) {
  const item = sanitizeItem(e.item);
  if (!item) return null;
  return {
    name: String(e.name || item.name || 'Untitled').slice(0, 60),
    author: String(e.author || '').slice(0, 40),
    description: String(e.description || '').slice(0, 200),
    preview: /^https:\/\//i.test(e.preview || '') ? String(e.preview) : null,
    item,
  };
}

test('today’s live gallery entries map exactly as before', () => {
  const got = galleryEntries(live, new Date(2026, 11, 19));
  assert.equal(got.length, 9);
  live.entries.forEach((raw, i) => {
    const { name, author, description, preview, item } = got[i];
    assert.deepEqual({ name, author, description, preview, item }, legacy(raw));
    assert.equal(got[i].scene, false);
    assert.equal(got[i].inSeason, false);
    assert.equal(got[i].raw, raw);
  });
});

test('scene entries are flagged in season by date; broken entries are dropped', () => {
  const json = { entries: [
    { name: 'Snow', season: 'winter', category: 'holiday', look: { vignette: 20 }, item: { type: 'viz' } },
    { name: 'Beach', season: 'summer', item: { type: 'viz' } },
    { name: 'Broken', item: { type: 'video', src: 'C:/a.mp4' } },
    null,
  ] };
  const got = galleryEntries(json, new Date(2026, 11, 19));
  assert.deepEqual(got.map((e) => [e.name, e.inSeason, e.scene]), [['Snow', true, true], ['Beach', false, false]]);
  assert.deepEqual(galleryEntries({}, new Date()), []);
  assert.deepEqual(galleryEntries(null, new Date()), []);
});

test('a downloaded file is kept while another library item still uses it', () => {
  const { localPathInUse } = require('../src/main/scene');
  const lib = [{ id: 'a', type: 'youtube', videoId: 'dh6jq_5givg', localPath: 'C:/v/dh6jq_5givg.mp4' }, { id: 'b', type: 'viz' }];
  assert.equal(localPathInUse(lib, 'C:/v/dh6jq_5givg.mp4'), true);
  assert.equal(localPathInUse(lib.slice(1), 'C:/v/dh6jq_5givg.mp4'), false);
  assert.equal(localPathInUse(undefined, 'x'), false);
});
