const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../src/main/scene');
const aurora = { type: 'web', name: 'Aurora', shaderPreset: 'aurora', options: {} };

test('sanitizeScene keeps a valid scene and drops unknown keys', () => {
  const s = sc.sanitizeScene({ lumina: 'scene', version: 1, name: 'Cabin fire', category: 'cozy', season: 'winter', evil: 1,
    item: { type: 'web', name: 'Fireplace', canvasPreset: 'fireplace', options: {} },
    look: { overlay: 'embers', grade: 'warm', vignette: 45, bogus: 3 },
    widgets: { clock: true, weatherLocation: 'X', hacked: true, date: false } });
  assert.equal(s.name, 'Cabin fire');
  assert.equal(s.category, 'cozy');
  assert.equal(s.season, 'winter');
  assert.equal('evil' in s, false);
  assert.equal('lumina' in s, false);
  assert.equal(s.look.overlay, 'embers');
  assert.equal('bogus' in s.look, false);
  assert.deepEqual(s.widgets, { clock: true });
});

test('sanitizeScene rejects scenes without a portable item', () => {
  assert.equal(sc.sanitizeScene(null), null);
  assert.equal(sc.sanitizeScene({ name: 'x' }), null);
  assert.equal(sc.sanitizeScene({ name: 'x', item: { type: 'video', src: 'C:/v.mp4' } }), null);
});

test('sanitizeScene drops unknown category, season and unsafe credit', () => {
  const s = sc.sanitizeScene({ name: 'x', category: 'weird', season: 'monsoon', item: aurora,
    credit: { name: 'A', url: 'javascript:alert(1)', license: 'CC BY' } });
  assert.equal(s.category, undefined);
  assert.equal(s.season, undefined);
  assert.equal(s.credit, undefined);
  const ok = sc.sanitizeScene({ name: 'y'.repeat(99), item: aurora,
    credit: { name: 'A'.repeat(200), url: 'https://www.youtube.com/watch?v=abcDEF12345', license: 'CC BY' } });
  assert.equal(ok.name.length, 60);
  assert.equal(ok.credit.name.length, 60);
  assert.equal(ok.credit.license, 'CC BY');
});

test('look values clamp and missing look stays absent', () => {
  const s = sc.sanitizeScene({ name: 'x', item: aurora, look: { brightness: 'NaN', blur: 1e9 } });
  assert.equal(s.look.brightness, 100);
  assert.equal(s.look.blur, 40);
  assert.equal(sc.sanitizeScene({ name: 'x', item: aurora }).look, undefined);
});

test('sceneFile wraps a scene and round-trips', () => {
  const s = sc.sanitizeScene({ name: 'x', category: 'space', item: aurora, look: { grain: 20 } });
  assert.deepEqual(sc.sceneFile(s), { lumina: 'scene', version: 1, ...s });
  assert.deepEqual(sc.sanitizeScene(sc.sceneFile(s)), s);
});

test('mergeWidgetFlags turns on named flags and keeps everything else', () => {
  const cur = { clock: false, weather: true, weatherLocation: 'Erie', color: '#ff0000', position: 'custom', posX: 10 };
  const m = sc.mergeWidgetFlags(cur, { clock: true });
  assert.equal(m.clock, true);
  assert.equal(m.weather, true);
  assert.equal(m.weatherLocation, 'Erie');
  assert.equal(m.color, '#ff0000');
  assert.equal(m.posX, 10);
  assert.deepEqual(sc.mergeWidgetFlags(cur, undefined), sc.normalizeWidgets(cur));
});

test('findIdenticalItem matches type + preset + options, ignoring name, key order and number vs string', () => {
  const lib = [
    { id: '1', type: 'web', name: 'Mine', canvasPreset: 'fireworks', options: { rate: 7, x: 'a' } },
    { id: '2', type: 'youtube', name: 'Loop', videoId: 'abcDEF12345' },
  ];
  assert.equal(sc.findIdenticalItem(lib, { type: 'web', name: 'Other', canvasPreset: 'fireworks', options: { x: 'a', rate: '7' } }).id, '1');
  assert.equal(sc.findIdenticalItem(lib, { type: 'web', canvasPreset: 'fireworks', options: { rate: 8, x: 'a' } }), undefined);
  assert.equal(sc.findIdenticalItem(lib, { type: 'web', shaderPreset: 'fireworks', options: { rate: 7, x: 'a' } }), undefined);
  assert.equal(sc.findIdenticalItem(lib, { type: 'youtube', videoId: 'abcDEF12345' }).id, '2');
});

test('sanitizeScene ignores non-string category, name and credit fields', () => {
  const s = sc.sanitizeScene({ name: {}, category: ['cozy'], item: aurora, credit: { name: 'A', url: ['https://a.com'], license: 'x' } });
  assert.equal(s.category, undefined);
  assert.equal(s.name, 'Aurora');
  assert.equal(s.credit, undefined);
  const c = sc.sanitizeScene({ name: 'x', item: aurora, credit: { name: {}, url: 'https://a.com', license: 5 } }).credit;
  assert.deepEqual(c, { name: '', url: 'https://a.com', license: '' });
});
