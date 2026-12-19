const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// On Electron 42 (#8), --disable-direct-composition stops a window re-parented into
// the desktop WorkerW from presenting at all: no "Intermediate D3D Window" is created
// and the static wallpaper stays visible. Electron 31 needed the switch; 42 must not have it.
test('wallpaper windows keep Direct Composition on (needed to paint inside WorkerW on Electron 42)', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  assert.doesNotMatch(main, /appendSwitch\(\s*['"]disable-direct-composition['"]/);
});
