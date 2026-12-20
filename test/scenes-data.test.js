const test = require('node:test');
const assert = require('node:assert/strict');
const { BUILTIN_SCENES } = require('../src/main/scenes');
const sc = require('../src/main/scene');

test('every built-in scene is already in sanitized form', () => {
  for (const { id, ...scene } of BUILTIN_SCENES) assert.deepEqual(sc.sanitizeScene(scene), scene, id);
});

test('ids are unique slugs and every vibe has at least four scenes', () => {
  const ids = BUILTIN_SCENES.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9-]+$/);
  for (const cat of Object.keys(sc.SCENE_CATEGORIES)) {
    assert.ok(BUILTIN_SCENES.filter((s) => s.category === cat).length >= 4, cat);
  }
  assert.ok(BUILTIN_SCENES.length >= 30);
});

test('every season has at least one built-in scene, and every scene comes from the shelf data', () => {
  for (const season of sc.SEASONS) assert.ok(BUILTIN_SCENES.some((s) => s.season === season), season);
  for (const s of BUILTIN_SCENES) assert.ok(s.category, `${s.id} has a category`);
});

test('every built-in scene has a small still', () => {
  const fs = require('fs'); const path = require('path');
  for (const { id } of BUILTIN_SCENES) {
    const f = path.join(__dirname, '..', 'assets', 'scenes', `${id}.webp`);
    assert.ok(fs.existsSync(f), `missing ${id}.webp`);
    assert.ok(fs.statSync(f).size <= 60 * 1024, `${id}.webp over 60 KB`);
  }
});
