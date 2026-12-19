// Dev-only: renders scenes in hidden windows and saves small WebP stills. Never touches the desktop.
//   npm run previews                              -> assets/scenes/<id>.webp for every built-in scene
//   node scripts/render-previews.js --gallery <dir>  -> <dir>/previews/<slug>.webp for each index.json entry
//                                                     without a preview, and sets that entry's preview URL
// Exit code 1 if any capture came out blank.
const fs = require('fs');
const os = require('os');
const path = require('path');

const rmProfile = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {} };

if (!process.versions.electron) {
  // Same as scripts/launch.js: ELECTRON_RUN_AS_NODE would make electron.exe a plain Node process.
  const { spawn } = require('child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  // A throwaway profile, so nothing is shared with an installed Lumina. Removed here, after Electron
  // has exited, because Chromium keeps files in it open until then.
  env.LUMINA_PREVIEWS_USERDATA = fs.mkdtempSync(path.join(os.tmpdir(), `lumina-previews-${process.pid}-`));
  spawn(require('electron'), [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env })
    .on('close', (code) => { rmProfile(env.LUMINA_PREVIEWS_USERDATA); process.exit(code ?? 1); });
} else {
  run();
}

function run() {
  const { pathToFileURL } = require('url');
  const { app, BrowserWindow } = require('electron');
  const { BUILTIN_SCENES } = require('../src/main/scenes');
  const { normalizeEffects, normalizeWidgets, parseGalleryEntry } = require('../src/main/scene');

  const ROOT = path.join(__dirname, '..');
  const PRELOAD = path.join(ROOT, 'src', 'preload', 'wallpaper-preload.js');
  const PAGE = path.join(ROOT, 'src', 'renderer', 'wallpaper', 'index.html');
  const GALLERY_RAW = 'https://raw.githubusercontent.com/chrisdfennell/lumina-gallery/main/previews/';
  const MAX_BYTES = 60 * 1024;

  // The Node parent hands us its throwaway profile; started straight under electron.exe, make one here.
  const userData = process.env.LUMINA_PREVIEWS_USERDATA || fs.mkdtempSync(path.join(os.tmpdir(), `lumina-previews-${process.pid}-`));
  app.setPath('userData', userData);
  if (!process.env.LUMINA_PREVIEWS_USERDATA) process.on('exit', () => rmProfile(userData));

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, '-');

  // Mirrors the web/youtube branches of mediaPayload in src/main/main.js.
  function payloadFor(item, look) {
    const effects = normalizeEffects(look);
    if (item.type === 'youtube') return { type: 'youtube', videoId: item.videoId, volume: 0, fit: 'cover', effects };
    const optq = Object.entries(item.options || {}).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
    const kind = item.shaderPreset ? 'shader' : item.canvasPreset ? 'canvas' : null;
    const src = kind
      ? `${pathToFileURL(path.join(ROOT, 'src', 'renderer', kind, 'index.html')).href}?preset=${encodeURIComponent(item.shaderPreset || item.canvasPreset)}${optq}`
      : item.url;
    const p = { type: 'web', src, fit: 'cover', effects };
    if (item.shaderCode) p.shaderCode = item.shaderCode;
    return p;
  }

  async function capture(item, look, widgets) {
    const win = new BrowserWindow({ show: false, width: 1280, height: 720, useContentSize: true,
      webPreferences: { preload: PRELOAD, backgroundThrottling: false, offscreen: true } });
    try {
      await win.loadFile(PAGE);
      win.webContents.send('wallpaper:play', payloadFor(item, look));
      win.webContents.send('wallpaper:widgets', normalizeWidgets(widgets));
      await sleep(item.type === 'youtube' ? 10000 : 4000);
      return (await win.webContents.capturePage()).toDataURL();
    } finally {
      win.destroy();
    }
  }

  // nativeImage has no WebP encoder; Chromium's canvas does.
  let helper;
  function encode(png, quality) {
    return helper.webContents.executeJavaScript(`(async () => {
      const img = new Image(); img.src = ${JSON.stringify(png)}; await img.decode();
      const c = document.createElement('canvas'); c.width = 480; c.height = 270;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, 480, 270);
      // sd over the full-size capture: thin lines average away at 480x270 (Constellation measured 3.6 there).
      const f = document.createElement('canvas'); f.width = img.naturalWidth; f.height = img.naturalHeight;
      const fx = f.getContext('2d'); fx.drawImage(img, 0, 0);
      const d = fx.getImageData(0, 0, f.width, f.height).data;
      let s = 0, s2 = 0; const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; s += l; s2 += l * l; }
      const m = s / n;
      return { webp: c.toDataURL('image/webp', ${quality}), sd: Math.sqrt(Math.max(0, s2 / n - m * m)) };
    })()`);
  }

  // Renders one scene to `file`; returns false if the capture was blank.
  async function still(label, scene, file) {
    const png = await capture(scene.item, scene.look, scene.widgets);
    const { webp, sd } = await encode(png, 0.82);
    if (sd < 4) { console.log(`BLANK ${label} (luminance sd ${sd.toFixed(1)})`); return false; }
    let buf = Buffer.from(webp.split(',')[1], 'base64');
    if (buf.length > MAX_BYTES) buf = Buffer.from((await encode(png, 0.7)).webp.split(',')[1], 'base64');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
    console.log(`wrote ${path.relative(process.cwd(), file).replace(/\\/g, '/')} (${(buf.length / 1024).toFixed(1)} KB)`);
    return true;
  }

  async function builtins() {
    let ok = true;
    for (const s of BUILTIN_SCENES) ok = (await still(s.id, s, path.join(ROOT, 'assets', 'scenes', `${s.id}.webp`))) && ok;
    return ok;
  }

  async function gallery(dir) {
    const indexFile = path.join(dir, 'index.json');
    const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    let ok = true;
    for (const raw of index.entries || []) {
      if (raw && raw.preview) continue;
      const e = parseGalleryEntry(raw);
      if (!e) { console.log(`skip ${raw && raw.name} (not a valid entry)`); continue; }
      const name = `${slug(e.name)}.webp`;
      if (await still(e.name, e, path.join(dir, 'previews', name))) raw.preview = GALLERY_RAW + name;
      else ok = false;
    }
    fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');
    return ok;
  }

  app.whenReady().then(async () => {
    let code = 1;
    try {
      helper = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
      await helper.loadURL('about:blank');
      const g = process.argv.indexOf('--gallery');
      const ok = g >= 0 ? await gallery(path.resolve(process.argv[g + 1] || '.')) : await builtins();
      code = ok ? 0 : 1;
    } catch (err) {
      console.error(err);
    }
    app.exit(code);
  });
}
