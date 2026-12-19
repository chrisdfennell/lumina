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
