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
function exportableItem(item) {
  const name = item.name;
  if (item.type === 'web') {
    const o = { type: 'web', name, options: item.options || {} };
    if (item.shaderPreset) o.shaderPreset = item.shaderPreset;
    if (item.canvasPreset) o.canvasPreset = item.canvasPreset;
    if (item.shaderCode) o.shaderCode = item.shaderCode;
    if (!o.shaderPreset && !o.canvasPreset) {
      if (item.url && /^https?:\/\//i.test(item.url)) o.url = item.url; else return null;
    }
    return o;
  }
  if (item.type === 'viz') return { type: 'viz', name, vizStyle: item.vizStyle || 'bars' };
  if (item.type === 'youtube') return { type: 'youtube', name, videoId: item.videoId, url: item.url };
  if (item.type === 'online') return { type: 'online', name, provider: item.provider, query: item.query, categories: item.categories, intervalMin: item.intervalMin };
  if (item.type === 'image' && /^https?:\/\//i.test(item.src || '')) return { type: 'image', name, src: item.src };
  return null;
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
    return { type: 'youtube', name, videoId, url: raw.url ? String(raw.url) : undefined, thumb: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` };
  }
  if (raw.type === 'online') return { type: 'online', name, provider: String(raw.provider || 'wallhaven'), query: String(raw.query || ''), categories: String(raw.categories || '111'), intervalMin: Number(raw.intervalMin) || 30 };
  if (raw.type === 'image' && raw.src && /^https?:\/\//i.test(raw.src)) return { type: 'image', name, src: String(raw.src) };
  return null;
}

module.exports = { OVERLAY_TYPES, GRADE_PRESETS, DEFAULT_EFFECTS, WIDGET_POSITIONS, normalizeEffects, normalizeWidgets, exportableItem, sanitizeItem };
