const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../src/main/scene');

test('normalizeEffects clamps numbers and drops unknown values', () => {
  const e = sc.normalizeEffects({ brightness: 999, blur: -3, speed: 'fast', overlay: 'lava', grade: 'noir', extra: 1 });
  assert.equal(e.brightness, 200);
  assert.equal(e.blur, 0);
  assert.equal(e.speed, 100);
  assert.equal(e.overlay, 'none');
  assert.equal(e.grade, 'noir');
  assert.equal('extra' in e, false);
  assert.deepEqual(sc.normalizeEffects(undefined), sc.DEFAULT_EFFECTS);
});

test('normalizeWidgets coerces flags and keeps valid settings', () => {
  const w = sc.normalizeWidgets({ clock: 1, weatherLocation: 'Erie', color: 'red', position: 'middle' });
  assert.equal(w.clock, true);
  assert.equal(w.weatherLocation, 'Erie');
  assert.equal(w.color, '#ffffff');
  assert.equal(w.position, 'top-left');
});

test('sanitizeItem accepts portable items and rejects local ones', () => {
  assert.deepEqual(
    sc.sanitizeItem({ type: 'web', name: 'A', canvasPreset: 'fireworks', options: { rate: 7 }, id: 'x' }),
    { type: 'web', name: 'A', options: { rate: 7 }, canvasPreset: 'fireworks' });
  assert.equal(sc.sanitizeItem({ type: 'video', src: 'C:/x.mp4' }), null);
  assert.equal(sc.sanitizeItem({ type: 'web', url: 'file:///C:/x.html' }), null);
  assert.equal(sc.sanitizeItem({ type: 'youtube', videoId: 'not an id' }), null);
  assert.equal(sc.sanitizeItem({ type: 'youtube', videoId: 'abcDEF12345' }).thumb,
    'https://i.ytimg.com/vi/abcDEF12345/hqdefault.jpg');
});

test('exportableItem output survives sanitizeItem unchanged', () => {
  const item = { id: 'x', type: 'web', name: 'Aurora', shaderPreset: 'aurora', options: {}, status: 'ready' };
  assert.deepEqual(sc.sanitizeItem(sc.exportableItem(item)), sc.exportableItem(item));
  assert.equal(sc.exportableItem({ type: 'video', src: 'C:/a.mp4' }), null);
});

test('export/import round trip is a fixed point for every portable type', () => {
  const items = [
    { type: 'web', name: 'W', shaderPreset: 'aurora', options: { a: 1 } },
    { type: 'web', name: 'U', url: 'https://example.com/x', options: {} },
    { type: 'youtube', name: 'Y', videoId: 'abcDEF12345' },
    { type: 'youtube', name: 'Y2', videoId: 'abcDEF12345', url: 'https://youtu.be/abcDEF12345' },
    { type: 'viz', name: 'V' },
    { type: 'online', name: 'O' },
    { type: 'online', name: 'O2', provider: 'reddit', query: 'cats', categories: '100', intervalMin: 10 },
    { type: 'image', name: 'I', src: 'https://example.com/a.jpg' },
  ];
  for (const it of items) {
    const out = sc.exportableItem(it);
    assert.ok(out, JSON.stringify(it));
    assert.deepStrictEqual(sc.sanitizeItem(out), out);
    assert.ok(!Object.values(out).includes(undefined));
  }
  assert.equal(sc.exportableItem(null), null);
  assert.equal(sc.exportableItem('x'), null);
});

test('normalizeStoredState drops malformed scenes and turns cut-off downloads into retryable errors', () => {
  const { normalizeStoredState } = require('../src/main/scene');
  const s = normalizeStoredState({
    scenes: [{ id: 'a', name: 'ok' }, null, 'x', [1], 7],
    library: [
      { id: 'y', type: 'youtube', videoId: 'dh6jq_5givg', status: 'downloading', progress: 40 },
      { id: 'u', type: 'urlvideo', url: 'https://e.x/v', status: 'downloading' },
      { id: 'r', type: 'youtube', videoId: 'Privy17nTks', status: 'ready', localPath: 'C:/v/p.mp4' },
      { id: 'w', type: 'web', status: 'downloading' },
    ],
  });
  assert.deepEqual(s.scenes, [{ id: 'a', name: 'ok' }]);
  assert.deepEqual(s.library.map((i) => [i.id, i.status, i.error]),
    [['y', 'error', 'Download interrupted'], ['u', 'error', 'Download interrupted'], ['r', 'ready', undefined], ['w', 'downloading', undefined]]);
  assert.deepEqual(normalizeStoredState({ scenes: { a: 1 } }).scenes, []);
  assert.deepEqual(normalizeStoredState({}).scenes, []);
});
