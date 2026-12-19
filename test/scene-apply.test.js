const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../src/main/scene');

const base = () => ({
  library: [{ id: 'a', type: 'web', name: 'Fire', canvasPreset: 'fireworks', options: {} }],
  assignments: { d1: 'a' },
  playlists: { d2: { items: ['a'], intervalSec: 60 } },
  effects: { d1: { brightness: 80 } },
  widgets: { d1: { weather: true, weatherLocation: 'Erie' } },
});
const scene = sc.sanitizeScene({ name: 'Cabin', item: { type: 'web', name: 'Fireplace', canvasPreset: 'fireplace', options: {} },
  look: { grade: 'warm' }, widgets: { clock: true } });

test('planApply adds the item once and assigns it', () => {
  let n = 0; const newId = () => `new${++n}`;
  const r = sc.planApply(base(), scene, ['d1'], newId);
  assert.equal(r.ok, true);
  assert.equal(r.library.length, 2);
  assert.equal(r.assignments.d1, 'new1');
  assert.equal(r.effects.d1.grade, 'warm');
  assert.equal(r.effects.d1.brightness, 100);
  assert.equal(r.widgets.d1.clock, true);
  assert.equal(r.widgets.d1.weather, true);
  assert.equal(r.widgets.d1.weatherLocation, 'Erie');
  const again = sc.planApply({ ...base(), library: r.library }, scene, ['d1'], newId);
  assert.equal(again.library.length, 2);
  assert.equal(again.assignments.d1, 'new1');
});

test('planApply on several monitors clears playlists and undo restores all', () => {
  const s0 = base();
  const r = sc.planApply(s0, scene, ['d1', 'd2'], () => 'n');
  assert.equal(r.playlists.d2, undefined);
  assert.equal(r.assignments.d2, 'n');
  const back = sc.restoreUndo(r, r.undo);
  assert.deepEqual(back.assignments, s0.assignments);
  assert.deepEqual(back.playlists, s0.playlists);
  assert.deepEqual(back.effects, s0.effects);
  assert.deepEqual(back.widgets, s0.widgets);
});

test('span key works like any display id', () => {
  const r = sc.planApply(base(), scene, ['span'], () => 'n');
  assert.equal(r.assignments.span, 'n');
  assert.equal(r.assignments.d1, 'a');
  assert.deepEqual(sc.restoreUndo(r, r.undo).assignments, base().assignments);
});

test('a scene without widgets leaves widgets alone', () => {
  const plain = sc.sanitizeScene({ name: 'x', item: { type: 'viz' } });
  const r = sc.planApply(base(), plain, ['d1'], () => 'n');
  assert.deepEqual(r.widgets, base().widgets);
  assert.deepEqual(r.effects.d1, sc.DEFAULT_EFFECTS);
});

test('planApply does not mutate its input', () => {
  const s0 = base(); const copy = JSON.parse(JSON.stringify(s0));
  sc.planApply(s0, scene, ['d1', 'd2'], () => 'n');
  assert.deepEqual(s0, copy);
});
