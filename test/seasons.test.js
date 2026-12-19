const test = require('node:test');
const assert = require('node:assert/strict');
const { seasonsOn, inSeason } = require('../src/main/scene');
const d = (y, m, day) => new Date(y, m - 1, day, 12);

test('season windows and their edges', () => {
  assert.deepEqual(seasonsOn(d(2026, 12, 19)), ['holiday', 'winter']);
  assert.deepEqual(seasonsOn(d(2026, 12, 1)), ['holiday', 'winter']);
  assert.deepEqual(seasonsOn(d(2026, 11, 30)), ['fall']);
  assert.deepEqual(seasonsOn(d(2026, 12, 31)), ['newyear', 'holiday', 'winter']);
  assert.deepEqual(seasonsOn(d(2027, 1, 1)), ['newyear', 'holiday', 'winter']);
  assert.deepEqual(seasonsOn(d(2027, 1, 6)), ['holiday', 'winter']);
  assert.deepEqual(seasonsOn(d(2027, 1, 7)), ['winter']);
  assert.deepEqual(seasonsOn(d(2027, 2, 14)), ['valentines', 'winter']);
  assert.deepEqual(seasonsOn(d(2027, 2, 15)), ['winter']);
  assert.deepEqual(seasonsOn(d(2028, 2, 29)), ['winter']);
  assert.deepEqual(seasonsOn(d(2028, 3, 1)), ['spring']);
  assert.deepEqual(seasonsOn(d(2027, 6, 1)), ['summer']);
  assert.deepEqual(seasonsOn(d(2027, 10, 31)), ['halloween', 'fall']);
  assert.deepEqual(seasonsOn(d(2027, 11, 1)), ['fall']);
});

test('inSeason orders narrowest season first', () => {
  const scenes = [{ name: 'w', season: 'winter' }, { name: 'n', season: 'newyear' }, { name: 's', season: 'summer' },
    { name: 'h', season: 'holiday' }, { name: 'x' }, { name: 'w2', season: 'winter' }];
  assert.deepEqual(inSeason(scenes, d(2026, 12, 31)).map((s) => s.name), ['n', 'h', 'w', 'w2']);
  assert.deepEqual(inSeason(scenes, d(2027, 4, 2)), []);
});
