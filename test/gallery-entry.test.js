const test = require('node:test');
const assert = require('node:assert/strict');
const { parseGalleryEntry } = require('../src/main/scene');

test('an old-format entry parses exactly as before', () => {
  const e = parseGalleryEntry({ name: 'Aurora Borealis', author: 'chrisdfennell', description: 'Flowing northern lights.',
    item: { type: 'web', name: 'Aurora Borealis', shaderPreset: 'aurora', options: {} } });
  assert.deepEqual(e, { name: 'Aurora Borealis', author: 'chrisdfennell', description: 'Flowing northern lights.', preview: null,
    item: { type: 'web', name: 'Aurora Borealis', shaderPreset: 'aurora', options: {} }, scene: false });
});

test('a new scene entry keeps its optional fields', () => {
  const e = parseGalleryEntry({ name: 'Ocean loop', author: 'a', description: 'd', category: 'nature', season: 'summer',
    preview: 'https://raw.githubusercontent.com/chrisdfennell/lumina-gallery/main/previews/ocean-loop.webp',
    credit: { name: 'Creator', url: 'https://www.youtube.com/watch?v=abcDEF12345', license: 'CC BY' },
    item: { type: 'youtube', name: 'Ocean', videoId: 'abcDEF12345' }, look: { vignette: 30 }, widgets: { clock: true } });
  assert.equal(e.scene, true);
  assert.equal(e.category, 'nature');
  assert.equal(e.season, 'summer');
  assert.equal(e.look.vignette, 30);
  assert.deepEqual(e.widgets, { clock: true });
  assert.equal(e.credit.license, 'CC BY');
});

test('bad entries are dropped or cleaned', () => {
  assert.equal(parseGalleryEntry({ name: 'x', item: { type: 'video', src: 'C:/a.mp4' } }), null);
  assert.equal(parseGalleryEntry('nope'), null);
  const e = parseGalleryEntry({ name: 'x', preview: 'http://insecure/p.png', author: 'b'.repeat(99), item: { type: 'viz' } });
  assert.equal(e.preview, null);
  assert.equal(e.author.length, 40);
});
