// Built-in scene shelf: plain data, already in sanitized form (see test/scenes-data.test.js).
const { sanitizeScene, normalizeEffects } = require('./scene');

const C = (preset, name, options) => ({ type: 'web', name, canvasPreset: preset, options });
const S = (preset, name, options) => ({ type: 'web', name, shaderPreset: preset, options });

// [id, name, category, season, item, look, widgets]
const ROWS = [
  ['rainy-city-night', 'Rainy city night', 'cozy', null, C('rainglass', 'Rain on Glass', { intensity: 10 }),
    { grade: 'cool', brightness: 125, saturation: 120, vignette: 50 }, { clock: true }],
  ['cabin-fire', 'Cabin fire', 'cozy', null, C('fireplace', 'Fireplace', {}),
    { overlay: 'embers', overlayIntensity: 35, grade: 'warm', vignette: 40 }],
  ['lava-lamp-lounge', 'Lava lamp lounge', 'cozy', null, S('lavalamp', 'Lava Lamp', {}),
    { grade: 'vintage', grain: 15 }],
  ['bokeh-evening', 'Bokeh evening', 'cozy', null, C('bokeh', 'Bokeh', { hue: 30 }),
    { grade: 'warm', brightness: 145, saturation: 130, vignette: 20 }, { clock: true, date: true }],
  ['synthwave-drive', 'Synthwave drive', 'tech', null, S('synthwave', 'Synthwave', {}),
    { audioReactive: 60, grain: 12 }],
  ['hex-grid', 'Hex grid', 'tech', null, C('hexgrid', 'Hex Grid', {}), { audioReactive: 40 }],
  ['green-terminal', 'Green terminal', 'tech', null, S('crt', 'Terminal', { tint: 'green' }),
    { overlay: 'matrix', overlayIntensity: 35, vignette: 40 }],
  ['circuit-board', 'Circuit board', 'tech', null, C('circuit', 'Circuit', { density: 6 }), null, { stats: true }],
  ['ocean-dusk', 'Ocean dusk', 'nature', null, S('ocean', 'Ocean Dusk', {}), { vignette: 25 }],
  ['northern-pines', 'Northern pines', 'nature', null, S('pines', 'Northern Pines', {}),
    { overlay: 'snow', overlayIntensity: 25 }],
  ['topo-map', 'Topo map', 'nature', null, S('topo', 'Topo Map', {}), { grain: 15 }],
  ['ink-garden', 'Ink garden', 'nature', null, S('ink', 'Ink', { hue: 330 }), { vignette: 25 }],
  ['deep-nebula', 'Deep nebula', 'space', null, S('nebula', 'Nebula', {}),
    { overlay: 'stars', overlayIntensity: 40 }],
  ['warp-drive', 'Warp', 'space', null, S('warp', 'Warp', {}),
    { audioReactive: 40, saturation: 130, vignette: 50, overlay: 'stars', overlayIntensity: 70 }],
  ['starfield-calm', 'Starfield calm', 'space', null, S('starfield', 'Starfield', { speed: 60 }), { vignette: 35 }],
  ['constellation-night', 'Constellation', 'space', null, C('constellation', 'Constellation', { density: 220 }),
    { brightness: 130, vignette: 25 }],
  ['string-lights', 'String lights', 'holiday', 'holiday', C('stringlights', 'String Lights', {}),
    { overlay: 'snow', overlayIntensity: 35 }],
  ['holly-bokeh', 'Holly bokeh', 'holiday', 'holiday', C('bokeh', 'Bokeh', { hue: 130 }),
    { overlay: 'snow', overlayIntensity: 25, grade: 'warm' }],
  ['snowy-pines', 'Snowy pines', 'holiday', 'winter', S('pines', 'Northern Pines', {}),
    { overlay: 'snow', overlayIntensity: 80, grade: 'cool' }],
  ['fireworks-new-year', 'Fireworks new year', 'holiday', 'newyear', C('fireworks', 'Fireworks', { rate: 7 }),
    { overlay: 'stars', overlayIntensity: 40 }, { clock: true }],
  ['valentine-glow', 'Valentine glow', 'cozy', 'valentines', C('bokeh', 'Bokeh', { hue: 340 }),
    { overlay: 'sakura', overlayIntensity: 40, grade: 'warm', brightness: 145, saturation: 130 }],
  ['spring-sakura', 'Spring sakura', 'nature', 'spring', S('clouds', 'Clouds', {}),
    { overlay: 'sakura', overlayIntensity: 50 }],
  ['summer-caustics', 'Summer caustics', 'nature', 'summer', S('caustics', 'Caustics', {}), { grade: 'vibrant' }],
  ['autumn-drift', 'Autumn drift', 'nature', 'fall', S('sunset', 'Sunset', {}),
    { overlay: 'leaves', overlayIntensity: 45, grade: 'warm' }],
  ['halloween-embers', 'Halloween embers', 'cozy', 'halloween', S('fire', 'Fire', {}),
    { overlay: 'embers', overlayIntensity: 50, grade: 'warm', brightness: 75, saturation: 125, vignette: 45 }],
];

const BUILTIN_SCENES = ROWS.map(([id, name, category, season, item, look, widgets]) => {
  const raw = { name, category, item };
  if (season) raw.season = season;
  if (look) raw.look = normalizeEffects(look);
  if (widgets) raw.widgets = widgets;
  return { id, ...sanitizeScene(raw) };
});

module.exports = { BUILTIN_SCENES };
