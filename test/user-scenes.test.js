const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../src/main/scene');

test('sceneFromMonitor keeps a portable item, the look and only the switched-on flags', () => {
  const s = sc.sceneFromMonitor({ name: '  My night  ',
    item: { id: 'a', type: 'web', name: 'Fire', canvasPreset: 'fireworks', options: { rate: 7 }, status: 'ready' },
    effects: { grade: 'warm' }, widgets: { clock: true, weather: false, weatherLocation: 'Erie' } });
  assert.deepEqual(s, { name: 'My night', item: { type: 'web', name: 'Fire', canvasPreset: 'fireworks', options: { rate: 7 } },
    look: sc.normalizeEffects({ grade: 'warm' }), widgets: { clock: true } });
});

test('sceneFromMonitor references a local item by id', () => {
  const s = sc.sceneFromMonitor({ name: '', item: { id: 'v', type: 'video', src: 'C:/v.mp4' }, effects: {}, widgets: {} });
  assert.equal(s.itemId, 'v');
  assert.equal(s.item, undefined);
  assert.equal(s.name, 'Untitled scene');
  assert.equal(s.widgets, undefined);
  assert.equal(sc.sceneFromMonitor({ name: 'x', item: null }), null);
});

test('planApply refuses a missing local item and uses a present one', () => {
  const state = { library: [{ id: 'v', type: 'video', src: 'C:/v.mp4' }], assignments: {}, playlists: {}, effects: {}, widgets: {} };
  const gone = sc.planApply(state, { name: 'x', itemId: 'zzz', look: sc.DEFAULT_EFFECTS }, ['d1'], () => 'n');
  assert.deepEqual(gone, { ok: false, error: 'The wallpaper this scene uses is no longer in your library.' });
  const r = sc.planApply(state, { name: 'x', itemId: 'v', look: sc.DEFAULT_EFFECTS }, ['d1'], () => 'n');
  assert.equal(r.assignments.d1, 'v');
  assert.equal(r.library.length, 1);
});

test('parseLuminaFile reads old presets and scene files', () => {
  const item = { type: 'web', name: 'Aurora', shaderPreset: 'aurora', options: {} };
  assert.deepEqual(sc.parseLuminaFile({ lumina: 'wallpaper-preset', version: 1, item }), { items: [item], scenes: [] });
  assert.equal(sc.parseLuminaFile({ items: [item, { type: 'video', src: 'C:/x' }, item] }).items.length, 2);
  const file = sc.sceneFile(sc.sanitizeScene({ name: 'S', item }));
  assert.deepEqual(sc.parseLuminaFile(file), { items: [], scenes: [sc.sanitizeScene(file)] });
  assert.deepEqual(sc.parseLuminaFile({ lumina: 'scene', item: { type: 'video', src: 'C:/x' } }), { items: [], scenes: [] });
  assert.deepEqual(sc.parseLuminaFile(null), { items: [], scenes: [] });
});
