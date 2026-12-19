# Lumina Premade Scenes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lumina opens to a shelf of ready-made scenes (item + per-monitor look + optional widgets) that apply in one click with Undo, gains 6 new shaders and 4 new canvas animations, lets users save, export and import their own scenes, and reads a bigger, categorized gallery that can hold scenes and credited CC BY YouTube loops.

**Architecture:** All scene logic (format, sanitizing, item matching, apply/undo planning, seasons, gallery parsing) lives in one Electron-free CommonJS module, `src/main/scene.js`, which `main.js` and `node --test` both require; the item/effects normalizers move there from `main.js` unchanged. Built-in scenes are plain data in `src/main/scenes.js` with stills in `assets/scenes/`. `main.js` adds thin IPC handlers that call the pure functions and write the results through `store.js`; the control window gets a Scenes panel at the top of the page.

**Tech Stack:** Electron 42, plain JS (CommonJS main, vanilla DOM renderer), WebGL1 fragment shaders, 2D canvas, `node:test` + `node:assert/strict` (Node 26 on this PC).

**Spec:** `docs/superpowers/specs/2026-12-19-lumina-premade-design.md`

## Global Constraints

- Tests: `node --test` only (`"test": "node --test"` in package.json, files `test/*.test.js`). No new test dependency, no new runtime dependency.
- Pure logic goes in modules that never `require('electron')` (`src/main/scene.js`, `src/main/scenes.js`), so tests can require them.
- Every new effect is original code written for Lumina: no pasted third-party shader code, no third-party assets.
- Every new effect respects the FPS cap and battery saver (`lumina:power` fps + render scale, already handled by both player pages; new code must use `W`/`H`/`DPR` in canvas and must not run its own timers) and audio-reactive (`u_audio` in shaders; the new `lumina:audio` level in canvas).
- Shaders must compile on WebGL1 integrated GPUs: constant loop bounds, at most 64 iterations per loop, fbm at most 6 octaves, no `fwidth`/`dFdx`/`dFdy`, no extensions, no textures.
- Canvas animations: no `createRadialGradient`/`createLinearGradient` inside per-item loops each frame (pre-render glow sprites in `init()`), particle/trace counts capped.
- Scene format (verbatim from spec): `{ lumina: 'scene', version: 1, name, category, season?, credit?, item: <exportable item>, look?: {effects}, widgets?: {flag: true, ...} }`. Unknown keys are dropped.
- Applying a scene: add the item only if no identical one exists (type + preset/url + options), assign it, replace that monitor's effects with the scene's look (missing fields = defaults), switch on only the widget flags the scene names; other widget settings stay. Undo restores the previous assignment, playlist, effects and widgets.
- Span mode: apply goes to the `'span'` key like other assignments. "All monitors" uses `describeDisplays()` ids.
- Custom GLSL in any scene or gallery entry goes through the existing `confirmShaderImport` before it is added.
- The Scenes view and first-launch shelf never touch the network. Nothing is added to the library without a click.
- The Scenes view must look designed and match the control window's existing style (`styles.css` tokens: `--bg-elev`, `--border`, `--radius-sm`, `--accent`, Segoe UI Variable); no stock/AI-template look (no glows, gradient text, pulsing, uppercase tracked labels), and no emoji as decoration in it. Load the `frontend-design` skill before styling.
- All dialogs and UI copy in plain American English, curly apostrophes and quotes like the existing toasts.
- Existing `.lumina` `wallpaper-preset` files (single `item` or `items` array) and old gallery entries (`name, author, description, preview, item`) keep working.
- Gallery work is a PR to `chrisdfennell/lumina-gallery`; the builder never merges it. Video loops are YouTube links only, CC BY uploads only (checked with yt-dlp's `license` field), each credited `credit: { name, url, license: 'CC BY' }`. No video file is ever committed anywhere.
- Preview stills come from `scripts/render-previews.js` (dev-only; `scripts/` is not in `build.files`), using a hidden Electron window and `capturePage()`. Built-in stills: `assets/scenes/<id>.webp`, 480x270, at most 60 KB each.
- Commit messages plain, no AI attribution of any kind. Work on branch `premade-scenes`; don't push unless asked.

## Review Focus

- Applying the same scene twice, or a scene whose item is already in the library with options saved as strings, numbers or in another key order: no duplicate library item (Task 2 test `findIdenticalItem matches...`, Task 11 test `planApply adds the item once`).
- A hostile or broken `.lumina` scene file or gallery entry (no item, local-file item, NaN/huge look numbers, unknown overlay, widget keys that aren't flags such as `weatherLocation`, a `javascript:` credit URL): sanitized or rejected, never a crash (Task 2 and Task 4 tests).
- "All monitors" and span mode, then Undo: every touched monitor gets back its assignment, playlist, effects and widgets, and nothing else changes (Task 11 tests `undo restores all` and `span key`).
- Season edges: Feb 29 in a leap year, Jan 6 vs Jan 7, Dec 31 in three seasons at once, Oct 31 vs Nov 1 (Task 3 tests).
- A user scene saved from a local file whose library item was later removed: Apply says so in plain words and assigns nothing (Task 13 test `planApply refuses a missing local item`).

---

## File map

| File | Responsibility |
| --- | --- |
| `src/main/scene.js` (new) | Normalizers moved from main.js; item export/sanitize; scene sanitize/file; item matching; widget merge; seasons; gallery entry parse; apply/undo planning; user-scene build; `.lumina` file parse. No Electron. |
| `src/main/scenes.js` (new) | `BUILTIN_SCENES` data array. No Electron. |
| `src/main/main.js` | Imports from scene.js; BUILTINS map gains new presets; `buildState().scenes`; IPC `scene:*`; gallery fetch uses `parseGalleryEntry`; import handles scene files. |
| `src/main/store.js` | `scenes: []` default + `setScenes`. |
| `src/preload/control-preload.js` | Scene API methods. |
| `src/renderer/shader/index.html` | 6 new presets + numeric/select option interpolation. |
| `src/renderer/canvas/index.html` | `lumina:audio` listener + 4 new animations. |
| `src/renderer/control/{index.html,renderer.js,styles.css}` | New effect cards + options; Scenes panel; toast action; gallery filters/search/Apply. |
| `scripts/render-previews.js` (new) | Dev-only still renderer. |
| `scripts/check-gallery.js` (new) | Dev-only validator for a gallery `index.json`. |
| `assets/scenes/*.webp` (new) | Built-in scene stills. |
| `test/*.test.js` (new) | node:test suites. |
| `README.md` | Scenes, new effects, gallery. |

---

### Task 1: Test runner and the pure scene module (moved normalizers)

**Files:**
- Create: `src/main/scene.js`, `test/scene-core.test.js`
- Modify: `package.json` (scripts), `src/main/main.js:34-87` (constants + normalizers) and `:2040-2081` (`exportableItem`, `sanitizeImported`)

**Interfaces:**
- Produces (from `src/main/scene.js`): `OVERLAY_TYPES`, `GRADE_PRESETS`, `DEFAULT_EFFECTS`, `WIDGET_POSITIONS`, `normalizeEffects(e) -> effects`, `normalizeWidgets(w) -> widgets`, `exportableItem(item) -> object|null`, `sanitizeItem(raw) -> object|null` (the old `sanitizeImported`, renamed). `clamp` stays internal.

- [ ] **Step 1: Write the failing test** `test/scene-core.test.js`

```js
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
```

- [ ] **Step 2: Add `"test": "node --test"` to package.json scripts; run `npm test`**
Expected: FAIL, `Cannot find module '../src/main/scene'`.

- [ ] **Step 3: Create `src/main/scene.js`**
Move `OVERLAY_TYPES`, `GRADE_PRESETS`, `DEFAULT_EFFECTS`, `clamp`, `normalizeEffects`, `WIDGET_POSITIONS`, `normalizeWidgets` out of main.js verbatim, and lift `exportableItem` / `sanitizeImported` out of `registerIpc` as `exportableItem` / `sanitizeItem`. Two behavior changes, both in `sanitizeItem`'s youtube branch: require `/^[\w-]{11}$/` for `videoId` (it goes into URLs) and set `thumb: https://i.ytimg.com/vi/<id>/hqdefault.jpg` so scene/gallery YouTube items get a card image. In main.js, `require('./scene')` for these names and replace every `sanitizeImported(` with `sanitizeItem(`; `effectsKey` and `widgetsActive` stay in main.js.

- [ ] **Step 4: Run `npm test`**
Expected: 4 tests PASS. Then `npm start`, confirm the control window opens and an existing wallpaper still plays (main.js still loads).

- [ ] **Step 5: Commit**

```bash
git add package.json src/main/scene.js src/main/main.js test/scene-core.test.js
git commit -m "Move item and effects normalizers into an Electron-free module; add node --test"
```

---

### Task 2: Scene format, widget merge and identical-item matching

**Files:**
- Modify: `src/main/scene.js`
- Test: `test/scene-format.test.js`

**Interfaces:**
- Consumes: `normalizeEffects`, `normalizeWidgets`, `sanitizeItem` (Task 1).
- Produces:
  - `SCENE_CATEGORIES = { cozy: 'Cozy', tech: 'Gaming & tech', nature: 'Nature', space: 'Space', holiday: 'Holiday & winter' }`
  - `SEASONS = ['newyear', 'valentines', 'halloween', 'holiday', 'winter', 'spring', 'summer', 'fall']` and `SEASON_LABELS = { newyear: 'New Year', valentines: 'Valentine’s Day', halloween: 'Halloween', holiday: 'Holidays', winter: 'Winter', spring: 'Spring', summer: 'Summer', fall: 'Fall' }`
  - `WIDGET_FLAGS = ['clock', 'seconds', 'date', 'weather', 'stats', 'graphs', 'nowplaying', 'battery', 'net', 'countdown']`
  - `sanitizeWidgetFlags(raw) -> { [flag]: true } | undefined` (undefined when none)
  - `sanitizeScene(raw) -> { name, category?, season?, credit?, item, look?, widgets? } | null` (does not require the `lumina` tag; null when the item fails `sanitizeItem`)
  - `sceneFile(scene) -> { lumina: 'scene', version: 1, ...scene }`
  - `mergeWidgetFlags(current, flags) -> widgets` = `normalizeWidgets({ ...current, ...flags })`, or `normalizeWidgets(current)` when flags is falsy
  - `itemKey(item) -> string`, `findIdenticalItem(library, item) -> item | undefined`

- [ ] **Step 1: Write the failing test** `test/scene-format.test.js`

```js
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
```

- [ ] **Step 2: Run `node --test test/scene-format.test.js`**
Expected: FAIL, `sc.sanitizeScene is not a function`.

- [ ] **Step 3: Implement the Produces list in `src/main/scene.js`**
`sanitizeScene`: name = `String(raw.name || item.name || 'Untitled scene').slice(0, 60)`; category kept only if a key of `SCENE_CATEGORIES`; season only if in `SEASONS`; credit only if `url` is `https://`, with `name` sliced to 60 and `license` to 20; `look` = `normalizeEffects(raw.look)` only when `raw.look` is an object; `widgets` = `sanitizeWidgetFlags(raw.widgets)`; omit absent optional keys (no `undefined` values) so `deepEqual` round-trips. `itemKey`: web = `web|shaderPreset|canvasPreset|url|shaderCode|` + options as sorted `k=String(v)` joined with `&`; youtube = `youtube|videoId`; viz = `viz|vizStyle||'bars'`; online = `online|provider|query|categories`; anything else = `type|src`.

- [ ] **Step 4: Run `npm test`**
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/scene.js test/scene-format.test.js
git commit -m "Scene format: sanitize, file wrapper, widget flag merge, identical-item match"
```

---

### Task 3: Seasons by date

**Files:**
- Modify: `src/main/scene.js`
- Test: `test/seasons.test.js`

**Interfaces:**
- Consumes: `SEASONS` (Task 2).
- Produces: `seasonsOn(date: Date) -> string[]` (narrowest window first, local time), `inSeason(scenes, date) -> scenes[]` (scenes whose `season` is in `seasonsOn(date)`, ordered by that list, stable within a season).

- [ ] **Step 1: Write the failing test** `test/seasons.test.js`

```js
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
```

- [ ] **Step 2: Run `node --test test/seasons.test.js`** — Expected: FAIL, `seasonsOn is not a function`.

- [ ] **Step 3: Implement with one window table, in `SEASONS` order**
`[id, fromMonth, fromDay, toMonth, toDay]`: newyear 12/31-1/1, valentines 2/1-2/14, halloween 10/1-10/31, holiday 12/1-1/6, winter 12/1-2/29, spring 3/1-5/31, summer 6/1-8/31, fall 9/1-11/30. Compare `month*100+day`; a window whose from > to wraps the year. `winter` ending 2/29 covers non-leap years too because Mar 1 is 301.

- [ ] **Step 4: Run `npm test`** — Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/scene.js test/seasons.test.js
git commit -m "Seasons by date, narrowest window first"
```

---

### Task 4: Gallery entry parsing (old and new format)

**Files:**
- Modify: `src/main/scene.js`
- Test: `test/gallery-entry.test.js`

**Interfaces:**
- Consumes: `sanitizeScene` (Task 2).
- Produces: `parseGalleryEntry(raw) -> { name, author, description, preview, item, category?, season?, credit?, look?, widgets?, scene: boolean } | null`. `preview` is the URL when `https://`, else `null`. `scene` is true when the entry has a look or widgets. Null when the item is invalid.

- [ ] **Step 1: Write the failing test** `test/gallery-entry.test.js`

```js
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
```

- [ ] **Step 2: Run `node --test test/gallery-entry.test.js`** — Expected: FAIL, `parseGalleryEntry is not a function`.

- [ ] **Step 3: Implement** on top of `sanitizeScene(raw)`, adding `author` (40), `description` (200), `preview`, `scene`; same caps as today's `gallery:fetch`.

- [ ] **Step 4: Run `npm test`** — Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/scene.js test/gallery-entry.test.js
git commit -m "Parse gallery entries with optional scene fields, old format unchanged"
```

---

### Task 5: Canvas audio hook, `fireplace` and `stringlights`

**Files:**
- Modify: `src/renderer/canvas/index.html` (message listener ~line 31, `ANIMS`), `src/main/main.js` (`BUILTINS.canvas`), `src/renderer/control/index.html` (Animations grid), `src/renderer/control/renderer.js` (`BUILTIN_OPTS`)
- Test: `test/effects-registry.test.js`

**Interfaces:**
- Produces: canvas presets `fireplace` (title "Fireplace"), `stringlights` (title "String Lights"); canvas global `audio` (0..1, from `{ type: 'lumina:audio', level }`) that later animations read. Options:
  - fireplace: `intensity` range 1-10 def 6 (flame height/particle rate), `hue` def 22.
  - stringlights: `count` range 12-40 step 2 def 24 (bulbs per strand), `palette` select `classic` (multicolor) / `warm` (warm white) / `candy` (red and white) / `ice` (blue and white), def `classic`.

- [ ] **Step 1: Write the failing test** `test/effects-registry.test.js`

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const read = (p) => fs.readFileSync(require('path').join(__dirname, '..', p), 'utf8');
const main = read('src/main/main.js');
const control = read('src/renderer/control/index.html');

const CANVAS = ['fireplace', 'stringlights'];
const SHADERS = [];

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
```

- [ ] **Step 2: Run `node --test test/effects-registry.test.js`** — Expected: FAIL on `ANIMS.fireplace`.

- [ ] **Step 3: Add the audio listener** in the canvas page's `message` handler: `lumina:audio` sets `audio = clamp(level, 0, 1)`. Existing animations stay as they are.

- [ ] **Step 4: Write `fireplace`** — dark hearth, log silhouettes along the bottom, flame tongues from additive (`'lighter'`) particles drawn with a glow sprite pre-rendered in `init()`, a few rising sparks; at most 400 particles; `intensity` scales spawn rate and height, `hue` shifts the flame color, `audio` adds up to +40% flame height.

- [ ] **Step 5: Write `stringlights`** — three sagging strands (catenary-like curves) across the upper half on a near-black backdrop, `count` bulbs per strand, each bulb with its own twinkle phase and a pre-rendered glow sprite per palette color; `audio` lifts overall brightness.

- [ ] **Step 6: Register both** in `BUILTINS.canvas` (main.js), add `<button class="shader-card" data-canvas="fireplace"><span class="sc-name">Fireplace</span></button>` and the String Lights card after "Rain on Glass", and add their option schemas to `BUILTIN_OPTS`.

- [ ] **Step 7: Run `npm test`** — Expected: all PASS.

- [ ] **Step 8: Check in the app** — `npm run dev`; click each new card: the live preview animates, every option changes it, no console errors. Add each to the library, apply it, set the FPS cap to 24 and switch on audio reactive at 100% with music playing: motion caps and reacts.

- [ ] **Step 9: Commit**

```bash
git add src/renderer/canvas/index.html src/main/main.js src/renderer/control/index.html src/renderer/control/renderer.js test/effects-registry.test.js
git commit -m "Add Fireplace and String Lights animations; canvas pages hear audio level"
```

---

### Task 6: `hexgrid` and `circuit` animations

**Files:** same as Task 5 (no new files); Test: `test/effects-registry.test.js` (`CANVAS` gains both ids)

**Interfaces:**
- Consumes: canvas `audio` global (Task 5).
- Produces: canvas presets `hexgrid` ("Hex Grid": `hue` def 190, `cell` range 18-60 def 34) and `circuit` ("Circuit": `hue` def 150, `density` range 1-10 def 5).

- [ ] **Step 1: Add `'hexgrid', 'circuit'` to `CANVAS` in the test; run it** — Expected: FAIL on `ANIMS.hexgrid`.
- [ ] **Step 2: Write `hexgrid`** — pointy-top hex outlines over the screen; pulse rings expand from random cells and brighten the outlines they cross; at most 6 live pulses; an `audio` level above 0.6 starts a pulse, at most one every 250 ms.
- [ ] **Step 3: Write `circuit`** — in `init()` build Manhattan traces on a grid (count from `density`, capped at 120) with round pads at the ends, drawn once to an offscreen canvas; each frame draws that layer and moves glowing pulses along the traces; `audio` raises the pulse spawn rate.
- [ ] **Step 4: Register both** (BUILTINS, cards after String Lights, `BUILTIN_OPTS`).
- [ ] **Step 5: Run `npm test`** — Expected: all PASS.
- [ ] **Step 6: Check in the app** as in Task 5 Step 8.
- [ ] **Step 7: Commit** — `git commit -m "Add Hex Grid and Circuit animations"` (same file list as Task 5).

---

### Task 7: Shader options plumbing and `ocean`, `lavalamp`, `ink`

**Files:**
- Modify: `src/renderer/shader/index.html`, `src/main/main.js` (`BUILTINS.shader`), `src/renderer/control/index.html` (Shaders grid), `src/renderer/control/renderer.js` (`BUILTIN_OPTS`)
- Test: `test/effects-registry.test.js` (`SHADERS` gains the three ids)

**Interfaces:**
- Produces: shader-page helpers `num(key, def, lo, hi) -> number` (clamped, NaN = def) and `glf(x) -> string` (`x.toFixed(4)`), used to interpolate option values into preset GLSL as literals. Only clamped numbers or fixed literal strings from a lookup table ever reach GLSL text. Presets: `ocean` ("Ocean Dusk", speed only), `lavalamp` ("Lava Lamp", speed + `hue` def 20), `ink` ("Ink", speed + `hue` def 330). Schemas in `BUILTIN_OPTS` are `[...SHADER_SPEED, { key: 'hue', label: 'Color', type: 'hue', def }]`.

- [ ] **Step 1: Add `'ocean', 'lavalamp', 'ink'` to `SHADERS`; run the test** — Expected: FAIL on `PRESETS.ocean`.
- [ ] **Step 2: Add `num`/`glf`** next to `speed` at the top of the script.
- [ ] **Step 3: Write `ocean`** — dusk sky gradient, a low sun with a glitter path, layered swells from summed sines plus `noise()`, foam on crests; `u_audio` raises swell height.
- [ ] **Step 4: Write `lavalamp`** — six metaballs (constant loop of 6) rising and falling in a tall glass-lit column, soft glow; `hue` sets the wax color; `u_audio` grows the blobs.
- [ ] **Step 5: Write `ink`** — domain-warped `fbm` ink clouds blooming and curling into clear water, darker cores, soft edges; `hue` tints the ink; `u_audio` speeds the bloom brightness.
- [ ] **Step 6: Register all three** (BUILTINS, cards after "Gradient", `BUILTIN_OPTS`).
- [ ] **Step 7: Run `npm test`** — Expected: all PASS.
- [ ] **Step 8: Check in the app** — each card's preview renders (not black; a compile error shows black), the hue slider changes the color, and the shader runs with the FPS cap at 24 and battery saver on (Settings).
- [ ] **Step 9: Commit**

```bash
git add src/renderer/shader/index.html src/main/main.js src/renderer/control/index.html src/renderer/control/renderer.js test/effects-registry.test.js
git commit -m "Add Ocean Dusk, Lava Lamp and Ink shaders with color options"
```

---

### Task 8: `topo`, `crt` and `pines` shaders

**Files:** same as Task 7; Test: `test/effects-registry.test.js` (`SHADERS` gains the three ids)

**Interfaces:**
- Consumes: `num`, `glf` (Task 7).
- Produces: `topo` ("Topo Map", speed + `hue` def 35), `crt` ("Terminal", speed + `tint` select `green`/`amber`/`white` def `green`, mapped through a fixed table of `vec3(...)` literals; an unknown value falls back to green), `pines` ("Northern Pines", speed only).

- [ ] **Step 1: Add `'topo', 'crt', 'pines'` to `SHADERS`; run the test** — Expected: FAIL on `PRESETS.topo`.
- [ ] **Step 2: Write `topo`** — contour lines of a slowly morphing `fbm` height field; line width from a constant over `u_res.y` (no `fwidth`); every fifth line heavier; `u_audio` brightens the lines.
- [ ] **Step 3: Write `crt`** — barrel-curved screen, scanlines, rows of hashed glyph blocks scrolling up, a blinking cursor, vignette and light flicker; `u_audio` adds bloom.
- [ ] **Step 4: Write `pines`** — aurora curtains (`fbm` bands) over three depth layers of pine silhouettes (stacked triangles per hashed column), stars above; `u_audio` brightens the aurora.
- [ ] **Step 5: Register all three** (BUILTINS, cards, `BUILTIN_OPTS`; crt uses `{ key: 'tint', label: 'Color', type: 'select', opts: [['green', 'Green'], ['amber', 'Amber'], ['white', 'White']], def: 'green' }`).
- [ ] **Step 6: Run `npm test`** — Expected: all PASS.
- [ ] **Step 7: Check in the app** as in Task 7 Step 8.
- [ ] **Step 8: Commit** — `git commit -m "Add Topo Map, Terminal and Northern Pines shaders"` (same file list as Task 7).

---

### Task 9: Built-in scenes data

**Files:**
- Create: `src/main/scenes.js`, `test/scenes-data.test.js`

**Interfaces:**
- Consumes: `sanitizeScene`, `SCENE_CATEGORIES`, `seasonsOn` (Tasks 2-3); preset ids from Tasks 5-8.
- Produces: `module.exports = { BUILTIN_SCENES }`, an array of `{ id, ...scene }` where `id` is a slug and the rest is already sanitized form.

The list (look values are the builder's within these notes; `item` is always `{ type: 'web', name, shaderPreset|canvasPreset, options }`):

| id | name | cat | season | item | look / widgets |
| --- | --- | --- | --- | --- | --- |
| rainy-city-night | Rainy city night | cozy | | canvas rainglass, intensity 6 | rain overlay, cool grade, vignette; clock |
| cabin-fire | Cabin fire | cozy | | canvas fireplace | embers, warm grade, vignette |
| lava-lamp-lounge | Lava lamp lounge | cozy | | shader lavalamp | vintage grade, grain |
| bokeh-evening | Bokeh evening | cozy | | canvas bokeh, hue 30 | warm grade; clock, date |
| synthwave-drive | Synthwave drive | tech | | shader synthwave | audioReactive 60, grain |
| hex-grid | Hex grid | tech | | canvas hexgrid | audioReactive 40 |
| green-terminal | Green terminal | tech | | shader crt, tint green | matrix overlay, vignette |
| circuit-board | Circuit board | tech | | canvas circuit | stats |
| ocean-dusk | Ocean dusk | nature | | shader ocean | light vignette |
| northern-pines | Northern pines | nature | | shader pines | snow overlay light |
| topo-map | Topo map | nature | | shader topo | grain |
| ink-garden | Ink garden | nature | | shader ink, hue 330 | soft vignette |
| deep-nebula | Deep nebula | space | | shader nebula | stars overlay |
| warp-drive | Warp | space | | shader warp | audioReactive 40 |
| starfield-calm | Starfield calm | space | | shader starfield, speed 60 | vignette |
| constellation-night | Constellation | space | | canvas constellation, density 140 | |
| string-lights | String lights | holiday | holiday | canvas stringlights | snow overlay |
| holly-bokeh | Holly bokeh | holiday | holiday | canvas bokeh, hue 130 | light snow, warm grade |
| snowy-pines | Snowy pines | holiday | winter | shader pines | heavy snow, cool grade |
| fireworks-new-year | Fireworks new year | holiday | newyear | canvas fireworks, rate 7 | stars overlay; clock |
| valentine-glow | Valentine glow | cozy | valentines | canvas bokeh, hue 340 | sakura overlay, warm grade |
| spring-sakura | Spring sakura | nature | spring | shader clouds | sakura overlay |
| summer-caustics | Summer caustics | nature | summer | shader caustics | vibrant grade |
| autumn-drift | Autumn drift | nature | fall | shader sunset | leaves overlay, warm grade |
| halloween-embers | Halloween embers | cozy | halloween | shader fire | embers overlay, noir grade, vignette |

- [ ] **Step 1: Write the failing test** `test/scenes-data.test.js`

```js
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
  assert.ok(BUILTIN_SCENES.length >= 20);
});

test('every season has at least one built-in scene', () => {
  for (const season of sc.SEASONS) assert.ok(BUILTIN_SCENES.some((s) => s.season === season), season);
});
```

- [ ] **Step 2: Run `node --test test/scenes-data.test.js`** — Expected: FAIL, `Cannot find module '../src/main/scenes'`.
- [ ] **Step 3: Write `src/main/scenes.js`** from the table. Build each `look` with `normalizeEffects({ ... })` (required from `./scene`) so the sanitize round-trip is exact; `widgets` only with `true` flags; no `undefined`-valued keys.
- [ ] **Step 4: Run `npm test`** — Expected: all PASS.
- [ ] **Step 5: Commit**

```bash
git add src/main/scenes.js test/scenes-data.test.js
git commit -m "Add 25 built-in scenes across five vibes and every season"
```

---

### Task 10: Preview stills script and built-in stills

**Files:**
- Create: `scripts/render-previews.js`, `assets/scenes/<id>.webp` (one per built-in scene)
- Modify: `test/scenes-data.test.js` (adds a still check), `package.json` (`"previews": "node scripts/render-previews.js"`)

**Interfaces:**
- Consumes: `BUILTIN_SCENES` (Task 9), `normalizeEffects`, `normalizeWidgets`, `parseGalleryEntry` (Tasks 1, 4); `src/preload/wallpaper-preload.js` channels `wallpaper:play`, `wallpaper:widgets`.
- Produces: `node scripts/render-previews.js` writes `assets/scenes/<id>.webp`; `node scripts/render-previews.js --gallery <dir>` writes `<dir>/previews/<slug>.webp` for each entry of `<dir>/index.json` that has no `preview`, and sets that entry's `preview` to `https://raw.githubusercontent.com/chrisdfennell/lumina-gallery/main/previews/<slug>.webp` (slug = lowercased name, non-alphanumerics to `-`). Exit code 1 if any capture was blank.

- [ ] **Step 1: Add the failing check** to `test/scenes-data.test.js`

```js
test('every built-in scene has a small still', () => {
  const fs = require('fs'); const path = require('path');
  for (const { id } of BUILTIN_SCENES) {
    const f = path.join(__dirname, '..', 'assets', 'scenes', `${id}.webp`);
    assert.ok(fs.existsSync(f), `missing ${id}.webp`);
    assert.ok(fs.statSync(f).size <= 60 * 1024, `${id}.webp over 60 KB`);
  }
});
```

- [ ] **Step 2: Run `node --test test/scenes-data.test.js`** — Expected: FAIL, `missing rainy-city-night.webp`.

- [ ] **Step 3: Write `scripts/render-previews.js`**
  - When `process.versions.electron` is unset, re-spawn Electron on this file with the same args and `ELECTRON_RUN_AS_NODE` removed (same pattern as `scripts/launch.js`), then exit with its code.
  - For each scene: a `BrowserWindow({ show: false, width: 1280, height: 720, webPreferences: { preload: wallpaper-preload.js, backgroundThrottling: false } })` loading `src/renderer/wallpaper/index.html`; after `did-finish-load` send `wallpaper:play` with `{ type: 'web', src: <file URL of shader|canvas index.html>?preset=..&<options>, fit: 'cover', effects: normalizeEffects(look) }` (the same query format as `mediaPayload` in main.js) or, for a youtube item, `{ type: 'youtube', videoId, volume: 0, fit: 'cover', effects }`; send `wallpaper:widgets` with `normalizeWidgets(widgets)`.
  - Wait 4 s (10 s for youtube), then `capturePage()`. If captures come back empty on this PC, switch the window to `webPreferences.offscreen: true` and keep the rest.
  - Encode in a second hidden helper window via `executeJavaScript`: draw the PNG data URL onto a 480x270 canvas, compute the luminance standard deviation from `getImageData`, return `{ webp: canvas.toDataURL('image/webp', 0.82), sd }`. `sd < 4` = blank: log `BLANK <id>`, skip the file, remember the failure. Electron's `nativeImage` has no WebP encoder; Chromium's canvas does.
  - If a still is over 60 KB, re-encode at 0.7.

- [ ] **Step 4: Run `npm run previews`** — Expected: 25 lines `wrote assets/scenes/<id>.webp`, no `BLANK`, exit 0. Open a few stills and confirm they show the scene with its overlay and grade.

- [ ] **Step 5: Run `npm test`** — Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add scripts/render-previews.js assets/scenes package.json test/scenes-data.test.js
git commit -m "Render built-in scene stills with a dev-only capture script"
```

---

### Task 11: Apply and Undo (main process)

**Files:**
- Modify: `src/main/scene.js`, `src/main/store.js`, `src/main/main.js` (`buildState`, `registerIpc`), `src/preload/control-preload.js`
- Test: `test/scene-apply.test.js`

**Interfaces:**
- Consumes: `findIdenticalItem`, `mergeWidgetFlags`, `normalizeEffects`, `inSeason`, `parseGalleryEntry`, `SCENE_CATEGORIES`, `SEASON_LABELS`, `BUILTIN_SCENES`.
- Produces:
  - `planApply(state, scene, displayIds, newId) -> { ok: true, itemId, library, assignments, playlists, effects, widgets, undo } | { ok: false, error }`. `state` = `{ library, assignments, playlists, effects, widgets }`; never mutated. A scene has either `item` (add if no identical one, id from `newId()`) or `itemId` (user scene from a local file; Task 13 adds the missing-item error). Per display: `assignments[id] = itemId`, `delete playlists[id]`, `effects[id] = normalizeEffects(scene.look)`, `widgets[id] = scene.widgets ? mergeWidgetFlags(widgets[id], scene.widgets) : widgets[id]`.
  - `undo = { targets: { [displayId]: { assignment, playlist, effects, widgets } } }`, deep clones of the previous values, `null` meaning "key was absent".
  - `restoreUndo(state, undo) -> { assignments, playlists, effects, widgets }` (new objects; null deletes the key).
  - store: `scenes: []` default (user scenes), `setScenes(scenes)`.
  - `buildState().scenes = { builtin, user, inSeason, undo: boolean, categories: [[id, label], ...], seasons: { [id]: label } }`, each entry a view `{ id, name, category, season, preview, kind: 'builtin'|'user', portable }`; built-in `preview` = file URL of `assets/scenes/<id>.webp`, user `preview` = `null`; `inSeason` from built-in + user scenes for `new Date()`.
  - IPC `scene:apply` `({ id, entry, displayId }) -> { ok, error?, state }` (`id` = built-in or user scene; `entry` = raw gallery entry, re-parsed with `parseGalleryEntry`, must have `scene: true`; shader code confirmed with `confirmShaderImport(1)`); `displayId === 'all'` = every `describeDisplays()` id. IPC `scene:undo () -> { ok, state }`.
  - Module variable `lastSceneUndo`; `clearSceneUndo()` is called from `assign:set`, `assign:clear`, `playlist:set`, `playlist:clear`, `profile:load` and `config:import`.
  - Preload: `applyScene(target, displayId)` (target `{ id }` or `{ entry }`), `undoScene()`.

- [ ] **Step 1: Write the failing test** `test/scene-apply.test.js`

```js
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
```

- [ ] **Step 2: Run `node --test test/scene-apply.test.js`** — Expected: FAIL, `sc.planApply is not a function`.
- [ ] **Step 3: Implement `planApply` and `restoreUndo`** in scene.js.
- [ ] **Step 4: Run `npm test`** — Expected: all PASS.
- [ ] **Step 5: Wire main/store/preload** per the Produces list. `scene:apply` writes all five collections through the store setters, sets `lastSceneUndo`, calls `reconcile()` and `broadcastState()` (reconcile already pushes changed effects and widgets live). `scene:undo` applies `restoreUndo` with `getState()`, clears the undo, reconciles and broadcasts; with no undo it returns `{ ok: false }`.
- [ ] **Step 6: Check in DevTools** — `npm run dev`, in the control window console: `await lumina.applyScene({ id: 'cabin-fire' }, (await lumina.getState()).displays[0].id)` puts the fireplace with embers on that monitor and one library item appears; running it again adds no second item; `await lumina.undoScene()` restores the previous wallpaper, effects and widgets. Repeat with Span mode on.
- [ ] **Step 7: Commit**

```bash
git add src/main/scene.js src/main/store.js src/main/main.js src/preload/control-preload.js test/scene-apply.test.js
git commit -m "Apply scenes to a monitor, all monitors or the span, with undo"
```

---

### Task 12: Scenes panel in the control window

**Files:**
- Modify: `src/renderer/control/index.html`, `src/renderer/control/renderer.js`, `src/renderer/control/styles.css`

**Interfaces:**
- Consumes: `state.scenes` and `api.applyScene` / `api.undoScene` (Task 11); `showPopover`, `positionPopover`, `toast`, `el` (renderer.js).
- Produces: `renderScenes()` (called from `render()`); `openSceneApplyMenu(anchor, target)` (monitor list + "All monitors" when more than one, mirroring `openApplyMenu`); `toast(msg, ms, action)` where `action = { label, onClick }` renders a button and makes the toast clickable; `sceneCard(view) -> HTMLElement` reused by Task 13.

- [ ] **Step 1: Load the `frontend-design` skill**, read `styles.css` top to bottom, and settle the card anatomy from the existing library cards (image on top, name row below), at 16:9.
- [ ] **Step 2: Markup** — a new first `<section class="panel scenes">` inside `<main class="content">`, above the drop zone: head with `<h2>Scenes</h2>`, hint "Finished looks, one click per monitor", an "Undo last scene" button (`#scene-undo`, hidden unless `state.scenes.undo`); body `#scenes` for the rows.
- [ ] **Step 3: `renderScenes()`** — rows in this order, each a label plus a horizontal strip (CSS grid, `grid-auto-flow: column`, fixed column width ~208px, `overflow-x: auto`, `scroll-snap-type: x mandatory`): "In season" (only when non-empty), "Yours" (only when non-empty; Task 13 fills it), then one row per entry of `state.scenes.categories`, in that order (labels come from main; don't duplicate the maps in the renderer). Card: still (`loading="lazy"`), name, a quiet meta line (category label, or `state.scenes.seasons[season]` for seasonal ones), and an "Apply" button that opens `openSceneApplyMenu`. A user card without a still gets a flat tinted panel whose hue comes from a hash of its name, with the name set large; no emoji, no icons-as-decoration.
- [ ] **Step 4: Apply and Undo** — after `applyScene` succeeds: `state = res.state; render(); toast('Scene applied', 8000, { label: 'Undo', onClick: undo })`; on `{ ok: false, error }` toast the error. `#scene-undo` and the toast action both call `api.undoScene()` then toast "Scene undone".
- [ ] **Step 5: First launch** — change the empty-library text to "Nothing here yet. Pick a scene above, or drop a file to get started." Nothing is added on launch.
- [ ] **Step 6: Check in the app** — run with an empty config (move `lumina-config.json` out of the userData folder first and put it back after; `npx electron scripts/diag.js` prints that folder) and with the network off: the Scenes panel shows every row with stills, In season shows the holiday and winter scenes today, Apply works on one monitor and "All monitors", Undo works from the toast and from the head button. Take a screenshot of the control window and compare it against the rest of the window: same type sizes, spacing, radii and colors; no element that looks pasted in from a template.
- [ ] **Step 7: Run `npm test`** — Expected: all PASS (no regressions).
- [ ] **Step 8: Commit**

```bash
git add src/renderer/control/index.html src/renderer/control/renderer.js src/renderer/control/styles.css
git commit -m "Scenes panel: shelf by vibe, In season row, apply menu and undo"
```

---

### Task 13: Your own scenes: save, rename, delete, export, import

**Files:**
- Modify: `src/main/scene.js`, `src/main/main.js` (`registerIpc`, `media:importItem`), `src/preload/control-preload.js`, `src/renderer/control/renderer.js`, `src/renderer/control/styles.css`
- Test: `test/user-scenes.test.js`

**Interfaces:**
- Consumes: `exportableItem`, `sanitizeItem`, `sanitizeScene`, `sceneFile`, `planApply`, `normalizeEffects`, `normalizeWidgets`, `WIDGET_FLAGS`; `sceneCard`, `openSceneApplyMenu` (Task 12).
- Produces:
  - `sceneFromMonitor({ item, effects, widgets, name }) -> scene | null`: name trimmed, sliced to 60, blank = "Untitled scene"; `item: exportableItem(item)` when portable, else `itemId: item.id`; `look: normalizeEffects(effects)`; `widgets` = the `WIDGET_FLAGS` that are on in `normalizeWidgets(widgets)`, omitted when none; null when `item` is missing.
  - `planApply` with `itemId` not in the library returns `{ ok: false, error: 'The wallpaper this scene uses is no longer in your library.' }`.
  - `parseLuminaFile(json) -> { items: object[], scenes: object[] }`: `lumina === 'scene'` gives one `sanitizeScene` result in `scenes`; otherwise `items` (array) or `item` go through `sanitizeItem` into `items`; invalid parts are dropped.
  - IPC: `scene:save ({ displayId, name }) -> { ok, error?, state }` (uses `currentItemIdFor(displayId)`; stores `{ id: randomUUID(), ...scene }`), `scene:rename ({ id, name })`, `scene:delete (id)`, `scene:export (id) -> { ok, error?, path? }` (save dialog "Export scene", default `<name>.lumina`, writes `sceneFile(scene)`; a scene with `itemId` returns `{ ok: false, error: 'Scenes that use a file on this PC can’t be exported. Shaders, animations, online sources and links can.' }`). Rename/delete/export only act on user scenes.
  - `media:importItem` uses `parseLuminaFile` per file: items go to the library as today, scenes go to the user scenes (never applied); shader code in either is confirmed once with `confirmShaderImport(count)`; returns `{ ok, added, scenesAdded, error?, state }`.
  - Preload: `saveScene(displayId, name)`, `renameScene(id, name)`, `deleteScene(id)`, `exportScene(id)`.

- [ ] **Step 1: Write the failing test** `test/user-scenes.test.js`

```js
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
```

- [ ] **Step 2: Run `node --test test/user-scenes.test.js`** — Expected: FAIL, `sc.sceneFromMonitor is not a function`.
- [ ] **Step 3: Implement** `sceneFromMonitor`, the missing-item branch in `planApply`, and `parseLuminaFile`.
- [ ] **Step 4: Run `npm test`** — Expected: all PASS.
- [ ] **Step 5: Wire main and preload** per the Produces list; `media:importItem` keeps its dialog title, filters and `{ ok, added }` keys.
- [ ] **Step 6: UI** — Scenes head gains "Save this monitor’s look…" (popover: pick the monitor when there is more than one, then a name input with placeholder "Name this scene" and a "Save scene" button) and "Import…" (calls `api.importItem`; toast "Imported 1 scene" / "Imported 2 presets and 1 scene"). User cards in "Yours" get a "More" button whose popover offers Rename (inline input), Export… and Delete (second step: "Delete “<name>”?" with Delete / Cancel). The library "Import preset…" toast reports scenes too.
- [ ] **Step 7: Check in the app** — save the look of a monitor showing a shader, rename it, export it, delete it, import the file back (it lands in Yours, nothing changes on screen), apply it. Save a scene from a local video, try Export (plain refusal), remove the video from the library, Apply (plain refusal, nothing assigned). Import an old `wallpaper-preset` file: it still lands in the library.
- [ ] **Step 8: Commit**

```bash
git add src/main/scene.js src/main/main.js src/preload/control-preload.js src/renderer/control/renderer.js src/renderer/control/styles.css test/user-scenes.test.js
git commit -m "Save, rename, delete, export and import your own scenes"
```

---

### Task 14: Gallery: categories, search, scene entries and credits in the app

**Files:**
- Modify: `src/main/main.js` (`gallery:fetch`), `src/renderer/control/index.html` (gallery modal), `src/renderer/control/renderer.js` (`openGallery`), `src/renderer/control/styles.css`

**Interfaces:**
- Consumes: `parseGalleryEntry`, `seasonsOn` (Tasks 3-4); `openSceneApplyMenu`, `api.applyScene({ entry }, displayId)` (Tasks 11-12).
- Produces: `gallery:fetch` returns `{ ok, entries, categories }` with each entry from `parseGalleryEntry` plus `inSeason: boolean` (its season is in `seasonsOn(new Date())`), and keeps the `raw` entry for `applyScene`; `categories` = `[[id, label], ...]`.

- [ ] **Step 1: Switch `gallery:fetch` to `parseGalleryEntry`**; run `npm test` (PASS), then open the gallery against today's live index: the 9 existing entries look and install exactly as before.
- [ ] **Step 2: Toolbar** — under the modal head: a search input ("Search the gallery", matches name, description and author, case-insensitive) and a row of filter chips: All, In season, one per category, Video loops (youtube items). Filtering is client-side over the fetched list; "No entries match." when empty.
- [ ] **Step 3: Cards** — keep the existing card; add a meta line (category label, season), a credit line for entries with `credit` ("Video: <name>, CC BY", a link button calling `api.openExternal(credit.url)`), and an "Apply" button (opens `openSceneApplyMenu` with `{ entry: raw }`) on entries where `scene` is true; "Add to library" stays on every card.
- [ ] **Step 4: Check against a local index** — write a scratch `index.json` mixing old entries, scene entries, a youtube entry with credit and a broken entry; serve it with a few lines of `node -e` using `http.createServer` on port 8765 (no new dependency); in the control window's DevTools run `lumina.setSettings({ galleryUrl: 'http://127.0.0.1:8765/index.json' })`. Filters, search, Apply, credit link and Add all work; the broken entry is absent; with the server stopped the modal shows the plain "Couldn’t reach the gallery…" message. Reset with `lumina.setSettings({ galleryUrl: '' })`.
- [ ] **Step 5: Commit**

```bash
git add src/main/main.js src/renderer/control/index.html src/renderer/control/renderer.js src/renderer/control/styles.css
git commit -m "Gallery: category filters, search, scene entries with apply, video credits"
```

---

### Task 15: Gallery PR content (`chrisdfennell/lumina-gallery`)

**Files (in the gallery repo):** `index.json`, `previews/*.webp`, `README.md`, `.github/PULL_REQUEST_TEMPLATE.md`
**Files (in Lumina):** Create `scripts/check-gallery.js`

**Interfaces:**
- Consumes: `parseGalleryEntry`, `SCENE_CATEGORIES` (Tasks 2, 4); `scripts/render-previews.js --gallery` (Task 10).
- Produces: `node scripts/check-gallery.js <path-to-index.json>` prints one line per problem and exits 1 on any: an entry that fails `parseGalleryEntry`; fewer than 30 entries; an entry without `preview` or `category`; a youtube item without `credit` whose `license` is `CC BY`; a preview URL not under `https://raw.githubusercontent.com/chrisdfennell/lumina-gallery/main/previews/` or whose file is missing next to the index.

- [ ] **Step 1: Write `scripts/check-gallery.js`; run it on the current index** (`gh repo clone chrisdfennell/lumina-gallery C:\Programming\apps\lumina-gallery` if not there) — Expected: exit 1 listing "9 entries, need 30" and the missing previews/categories.
- [ ] **Step 2: Branch** `more-scenes` in the gallery clone.
- [ ] **Step 3: Entries** — keep the 9 existing entries' fields as they are and add `category`; add at least 21 more across the five vibes, using the new effects and look variations that differ from the built-in shelf, with seasonal ones for every season.
- [ ] **Step 4: Video loops** — pick 4-6 calm loops (rain, fireplace, ocean, snow, space). For each candidate run `C:\Programming\apps\lumina\bin\yt-dlp.exe --skip-download --print "%(license)s|%(playable_in_embed)s|%(uploader)s|%(uploader_url)s|%(title)s" <url>`; keep it only when the license prints `Creative Commons Attribution license (reuse allowed)` and embed is `True`. Entry: youtube item, `credit: { name: <uploader>, url: <video URL>, license: 'CC BY' }`, a look, a category.
- [ ] **Step 5: Previews** — from the Lumina repo: `node scripts/render-previews.js --gallery C:\Programming\apps\lumina-gallery`. Expected: every entry gets a still, no `BLANK`. A video loop that renders blank keeps no preview; drop it or pick another loop.
- [ ] **Step 6: README and PR template** — document the new optional fields (`category` ids, `season` ids, `look`, `widgets`, `credit`), the scene `.lumina` export, the video-loop rule (YouTube, CC BY only, credited, never upload video files), and that previews are rendered by Lumina. Plain English, keep the existing tone.
- [ ] **Step 7: Validate** — `node C:\Programming\apps\lumina\scripts\check-gallery.js C:\Programming\apps\lumina-gallery\index.json` exits 0; then point the app's `galleryUrl` at the branch's raw `index.json` and click through a few entries of each kind.
- [ ] **Step 8: Commit and open the PR (do not merge)**

```bash
git add index.json previews README.md .github/PULL_REQUEST_TEMPLATE.md
git commit -m "Grow the gallery to 30+ entries with previews, categories, seasons, scenes and credited video loops"
git push -u origin more-scenes
gh pr create --title "Gallery: 30+ entries, previews, categories, seasons, video loops" --body "<summary, then a table of every video loop: title, uploader, URL, license check output>"
```

And in Lumina: `git add scripts/check-gallery.js && git commit -m "Add a gallery index checker for contributors"`.

---

### Task 16: README

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update** the Sources table (19 shaders and 11 animations, naming the new ones), add a "Scenes" section (starter shelf, In season, Apply to a monitor or all monitors with Undo, save your own, export/import scene `.lumina` files), update the Community gallery section (categories, search, scene entries, credited CC BY video loops that stream from YouTube, the new optional fields in the example), add `npm test` and `npm run previews` under Getting started, and tick roadmap lines for premade scenes and seasonal packs. Keep the README's existing style.
- [ ] **Step 2: Verify** every claim against the code (counts, button names, file format) and run `npm test` once more — Expected: all PASS.
- [ ] **Step 3: Commit** — `git add README.md && git commit -m "README: scenes, new effects, bigger gallery"`.
