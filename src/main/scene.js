// Pure (Electron-free) item, effects and widget normalizers, shared by main.js and tests.

// Per-monitor visual effects. Percent values are 100 = unchanged; blur is px.
const OVERLAY_TYPES = ['none', 'rain', 'snow', 'fireflies', 'matrix', 'leaves', 'sakura', 'embers', 'stars'];
const GRADE_PRESETS = ['none', 'warm', 'cool', 'noir', 'vintage', 'vibrant'];
const DEFAULT_EFFECTS = { brightness: 100, saturation: 100, blur: 0, speed: 100, parallax: 0, audioReactive: 0, overlay: 'none', overlayIntensity: 50, vignette: 0, grain: 0, grade: 'none', kenBurns: 0 };
const clamp = (v, lo, hi, dflt) =>
  (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : dflt);
function normalizeEffects(e) {
  e = e || {};
  return {
    brightness: clamp(e.brightness, 0, 200, 100),
    saturation: clamp(e.saturation, 0, 200, 100),
    blur: clamp(e.blur, 0, 40, 0),
    speed: clamp(e.speed, 25, 200, 100),
    parallax: clamp(e.parallax, 0, 100, 0),
    audioReactive: clamp(e.audioReactive, 0, 100, 0),
    overlay: OVERLAY_TYPES.includes(e.overlay) ? e.overlay : 'none',
    overlayIntensity: clamp(e.overlayIntensity, 0, 100, 50),
    vignette: clamp(e.vignette, 0, 100, 0),
    grain: clamp(e.grain, 0, 100, 0),
    grade: GRADE_PRESETS.includes(e.grade) ? e.grade : 'none',
    kenBurns: clamp(e.kenBurns, 0, 100, 0),
  };
}

// Per-monitor info widgets (clock / date / weather / system stats / …).
const WIDGET_POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'custom'];
function normalizeWidgets(w) {
  w = w || {};
  return {
    clock: !!w.clock,
    seconds: !!w.seconds,
    date: !!w.date,
    weather: !!w.weather,
    weatherLocation: typeof w.weatherLocation === 'string' ? w.weatherLocation.slice(0, 60) : '',
    stats: !!w.stats,
    graphs: !!w.graphs,
    nowplaying: !!w.nowplaying,
    battery: !!w.battery,
    net: !!w.net,
    countdown: !!w.countdown,
    countdownLabel: typeof w.countdownLabel === 'string' ? w.countdownLabel.slice(0, 30) : '',
    // "YYYY-MM-DDTHH:MM" from the datetime-local input; invalid → empty.
    countdownTo: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(w.countdownTo || '') ? String(w.countdownTo).slice(0, 19) : '',
    position: WIDGET_POSITIONS.includes(w.position) ? w.position : 'top-left',
    posX: clamp(w.posX, 0, 95, 4),   // % from left, custom position only
    posY: clamp(w.posY, 0, 95, 6),   // % from top
    size: clamp(w.size, 50, 200, 100),      // % scale
    opacity: clamp(w.opacity, 30, 100, 100),
    color: /^#[0-9a-f]{6}$/i.test(w.color || '') ? w.color : '#ffffff',
  };
}

// Only portable items export: shaders, animations, custom GLSL, visualizer,
// online sources, YouTube links, and remote images. Local files are skipped.
// Same portable-item rules as import, so export and import are a fixed point.
function exportableItem(item) {
  return sanitizeItem(item);
}

function sanitizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || 'Imported wallpaper').slice(0, 60);
  if (raw.type === 'web') {
    const o = { type: 'web', name, options: (raw.options && typeof raw.options === 'object') ? raw.options : {} };
    if (raw.shaderPreset) o.shaderPreset = String(raw.shaderPreset);
    if (raw.canvasPreset) o.canvasPreset = String(raw.canvasPreset);
    if (raw.shaderCode) o.shaderCode = String(raw.shaderCode);
    if (!o.shaderPreset && !o.canvasPreset) {
      if (raw.url && /^https?:\/\//i.test(raw.url)) o.url = String(raw.url); else return null;
    }
    return o;
  }
  if (raw.type === 'viz') return { type: 'viz', name, vizStyle: String(raw.vizStyle || 'bars') };
  if (raw.type === 'youtube') {
    const videoId = String(raw.videoId || '');
    if (!/^[\w-]{11}$/.test(videoId)) return null; // goes into URLs
    const o = { type: 'youtube', name, videoId, thumb: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` };
    if (raw.url) o.url = String(raw.url);
    return o;
  }
  if (raw.type === 'online') return { type: 'online', name, provider: String(raw.provider || 'wallhaven'), query: String(raw.query || ''), categories: String(raw.categories || '111'), intervalMin: Number(raw.intervalMin) || 30 };
  if (raw.type === 'image' && raw.src && /^https?:\/\//i.test(raw.src)) return { type: 'image', name, src: String(raw.src) };
  return null;
}

// ---- Scenes: an item plus optional look (effects) and widget flags ----
const SCENE_CATEGORIES = { cozy: 'Cozy', tech: 'Gaming & tech', nature: 'Nature', space: 'Space', holiday: 'Holiday & winter' };
const SEASONS = ['newyear', 'valentines', 'halloween', 'holiday', 'winter', 'spring', 'summer', 'fall'];
const SEASON_LABELS = { newyear: 'New Year', valentines: 'Valentine’s Day', halloween: 'Halloween', holiday: 'Holidays', winter: 'Winter', spring: 'Spring', summer: 'Summer', fall: 'Fall' };
const WIDGET_FLAGS = ['clock', 'seconds', 'date', 'weather', 'stats', 'graphs', 'nowplaying', 'battery', 'net', 'countdown'];

function sanitizeWidgetFlags(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  for (const f of WIDGET_FLAGS) if (raw[f] === true) out[f] = true;
  return Object.keys(out).length ? out : undefined;
}

function sanitizeScene(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const item = sanitizeItem(raw.item);
  if (!item) return null;
  const str = (v) => (typeof v === 'string' ? v : '');
  const s = { name: (str(raw.name) || item.name || 'Untitled scene').slice(0, 60) };
  if (typeof raw.category === 'string' && Object.hasOwn(SCENE_CATEGORIES, raw.category)) s.category = raw.category;
  if (SEASONS.includes(raw.season)) s.season = raw.season;
  const c = raw.credit;
  if (c && typeof c === 'object' && /^https:\/\//i.test(str(c.url))) {
    s.credit = { name: str(c.name).slice(0, 60), url: c.url, license: str(c.license).slice(0, 20) };
  }
  s.item = item;
  if (raw.look && typeof raw.look === 'object') s.look = normalizeEffects(raw.look);
  const widgets = sanitizeWidgetFlags(raw.widgets);
  if (widgets) s.widgets = widgets;
  return s;
}

const sceneFile = (scene) => ({ lumina: 'scene', version: 1, ...scene });

// A user scene from what a monitor shows now; local files are referenced by id (not exportable).
function sceneFromMonitor({ item, effects, widgets, name } = {}) {
  if (!item) return null;
  const s = { name: String(name || '').trim().slice(0, 60) || 'Untitled scene' };
  const portable = exportableItem(item);
  if (portable) s.item = portable; else s.itemId = item.id;
  s.look = normalizeEffects(effects);
  const flags = sanitizeWidgetFlags(normalizeWidgets(widgets));
  if (flags) s.widgets = flags;
  return s;
}

// Any .lumina file (old preset, preset list or scene), untrusted: invalid parts are dropped.
function parseLuminaFile(json) {
  const out = { items: [], scenes: [] };
  if (!json || typeof json !== 'object') return out;
  if (json.lumina === 'scene') {
    const s = sanitizeScene(json);
    if (s) out.scenes.push(s);
    return out;
  }
  const raw = Array.isArray(json.items) ? json.items : [json.item];
  out.items = raw.map(sanitizeItem).filter(Boolean);
  return out;
}

const mergeWidgetFlags = (current, flags) =>
  normalizeWidgets(flags ? { ...current, ...flags } : current);

function itemKey(item) {
  const i = item || {};
  switch (i.type) {
    case 'web': {
      const o = i.options && typeof i.options === 'object' ? i.options : {};
      const opts = Object.keys(o).sort().map((k) => `${k}=${String(o[k])}`).join('&');
      return ['web', i.shaderPreset || '', i.canvasPreset || '', i.url || '', i.shaderCode || '', opts].join('|');
    }
    case 'youtube': return `youtube|${i.videoId || ''}`;
    case 'viz': return `viz|${i.vizStyle || 'bars'}`;
    case 'online': return `online|${i.provider || ''}|${i.query || ''}|${i.categories || ''}`;
    default: return `${i.type}|${i.src || ''}`;
  }
}

const findIdenticalItem = (library, item) => {
  const k = itemKey(item);
  return (library || []).find((l) => itemKey(l) === k);
};

// A loaded or imported config, in place: malformed scenes are dropped (buildScenesState must not throw),
// and downloads cut off by quitting become errors, so Retry shows and apply/install restart them.
function normalizeStoredState(s) {
  s.scenes = Array.isArray(s.scenes) ? s.scenes.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : [];
  for (const it of Array.isArray(s.library) ? s.library : []) {
    if (it && it.status === 'downloading' && (it.type === 'youtube' || it.type === 'urlvideo')) {
      it.status = 'error'; it.error = 'Download interrupted';
    }
  }
  return s;
}

// Downloaded files can be shared by library items; one is deleted only when nothing uses it.
const localPathInUse = (library, p) => (library || []).some((i) => i.localPath === p);

// [id, fromMonth, fromDay, toMonth, toDay] in SEASONS order (narrowest first); from > to wraps the year.
const SEASON_WINDOWS = [
  ['newyear', 12, 31, 1, 1], ['valentines', 2, 1, 2, 14], ['halloween', 10, 1, 10, 31], ['holiday', 12, 1, 1, 6],
  ['winter', 12, 1, 2, 29], ['spring', 3, 1, 5, 31], ['summer', 6, 1, 8, 31], ['fall', 9, 1, 11, 30],
];

function seasonsOn(date) {
  const md = (date.getMonth() + 1) * 100 + date.getDate();
  return SEASON_WINDOWS.filter(([, fm, fd, tm, td]) => {
    const from = fm * 100 + fd, to = tm * 100 + td;
    return from <= to ? md >= from && md <= to : md >= from || md <= to;
  }).map(([id]) => id);
}

function inSeason(scenes, date) {
  const order = seasonsOn(date);
  return order.flatMap((id) => scenes.filter((s) => s.season === id));
}

// Gallery entries: old format (name/author/description/preview/item) plus optional scene fields.
function parseGalleryEntry(raw) {
  const s = sanitizeScene(raw);
  if (!s) return null;
  return {
    ...s,
    author: String(raw.author || '').slice(0, 40),
    description: String(raw.description || '').slice(0, 200),
    preview: /^https:\/\//i.test(raw.preview || '') ? String(raw.preview) : null,
    scene: !!(s.look || s.widgets),
  };
}

// gallery:fetch's list: parsed entries, flagged in season on `date`, with the raw entry kept for scene:apply.
function galleryEntries(json, date) {
  const now = seasonsOn(date);
  return (Array.isArray(json && json.entries) ? json.entries : []).map((raw) => {
    const e = parseGalleryEntry(raw);
    return e && { ...e, inSeason: !!e.season && now.includes(e.season), raw };
  }).filter(Boolean);
}

// ---- Applying a scene to displays, and undoing it ----
const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const PER_DISPLAY = [['assignments', 'assignment'], ['playlists', 'playlist'], ['effects', 'effects'], ['widgets', 'widgets']];
const copyCollections = (state) =>
  Object.fromEntries(PER_DISPLAY.map(([k]) => [k, clone(state[k] || {})]));

// state = { library, assignments, playlists, effects, widgets }; never mutated.
function planApply(state, scene, displayIds, newId) {
  const library = [...(state.library || [])];
  let itemId = scene.itemId;
  if (!scene.item && !library.some((i) => i.id === itemId)) {
    return { ok: false, error: 'The wallpaper this scene uses is no longer in your library.' };
  }
  if (scene.item) {
    const same = findIdenticalItem(library, scene.item);
    if (same) itemId = same.id;
    else { itemId = newId(); library.push({ id: itemId, ...clone(scene.item) }); }
  }
  const next = copyCollections(state);
  const undo = { targets: {} };
  for (const id of new Set(displayIds)) {
    undo.targets[id] = Object.fromEntries(PER_DISPLAY.map(([k, u]) => [u, clone(next[k][id])]));
    next.assignments[id] = itemId;
    delete next.playlists[id];
    next.effects[id] = normalizeEffects(scene.look);
    if (scene.widgets) next.widgets[id] = mergeWidgetFlags(next.widgets[id], scene.widgets);
  }
  return { ok: true, itemId, library, ...next, undo };
}

// Returns new { assignments, playlists, effects, widgets }; a null in the undo deletes the key.
function restoreUndo(state, undo) {
  const out = copyCollections(state);
  for (const [id, t] of Object.entries(undo.targets)) {
    for (const [k, u] of PER_DISPLAY) {
      if (t[u] == null) delete out[k][id]; else out[k][id] = clone(t[u]);
    }
  }
  return out;
}

module.exports = { planApply, sceneFromMonitor, parseLuminaFile, restoreUndo, OVERLAY_TYPES, GRADE_PRESETS, DEFAULT_EFFECTS, WIDGET_POSITIONS, normalizeEffects, normalizeWidgets, exportableItem, sanitizeItem,
  SCENE_CATEGORIES, SEASONS, SEASON_LABELS, WIDGET_FLAGS, sanitizeWidgetFlags, sanitizeScene, sceneFile, mergeWidgetFlags, itemKey, findIdenticalItem, localPathInUse, normalizeStoredState, seasonsOn, inSeason, parseGalleryEntry, galleryEntries };
