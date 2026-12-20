const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const read = (p) => fs.readFileSync(require('path').join(__dirname, '..', p), 'utf8');
const main = read('src/main/main.js');
const control = read('src/renderer/control/index.html');

const CANVAS = ['fireplace', 'stringlights', 'hexgrid', 'circuit', 'vinyl', 'blueprint', 'campfire'];
const SHADERS = ['ocean', 'lavalamp', 'ink', 'topo', 'crt', 'pines', 'dunes', 'deepsea', 'pixelsky', 'snowglobe', 'cityrain'];

test('each new canvas animation is registered everywhere', () => {
  const page = read('src/renderer/canvas/index.html');
  for (const id of CANVAS) {
    assert.match(page, new RegExp(`\\n    ${id}: \\{`), `ANIMS.${id}`);
    assert.match(main, new RegExp(`\\b${id}: '`), `BUILTINS.canvas.${id}`);
    assert.match(control, new RegExp(`data-canvas="${id}"`), `card ${id}`);
  }
  assert.match(page, /lumina:audio/);
});

test('each new shader is registered everywhere and avoids WebGL1 extensions', () => {
  const page = read('src/renderer/shader/index.html');
  for (const id of SHADERS) {
    assert.match(page, new RegExp(`\\n    ${id}: \``), `PRESETS.${id}`);
    assert.match(main, new RegExp(`\\b${id}: '`), `BUILTINS.shader.${id}`);
    assert.match(control, new RegExp(`data-shader="${id}"`), `card ${id}`);
  }
  assert.doesNotMatch(page, /fwidth|dFdx|dFdy|#extension/);
});

test('every built-in scene uses an effect the app can add and the player can draw', () => {
  const { BUILTIN_SCENES } = require('../src/main/scenes');
  const shaderPage = read('src/renderer/shader/index.html');
  const canvasPage = read('src/renderer/canvas/index.html');
  for (const { id, item } of BUILTIN_SCENES) {
    const name = item.shaderPreset || item.canvasPreset;
    const page = item.shaderPreset ? shaderPage : canvasPage;
    assert.match(main, new RegExp(`\\b${name}: '`), `${id}: BUILTINS has ${name}`);
    assert.match(page, new RegExp(`\\n    ${name}: [\\{\`]`), `${id}: player has ${name}`);
  }
});
