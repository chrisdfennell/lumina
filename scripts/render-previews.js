// Dev-only: renders scenes in hidden windows and saves small WebP stills. Never touches the desktop.
//   npm run previews                              -> assets/scenes/<id>.webp for every built-in scene
//   node scripts/render-previews.js --gallery <dir>  -> <dir>/previews/<slug>.webp for each index.json entry
//                                                     without a preview, and sets that entry's preview URL
//                                                     (YouTube entries: from a 6 s clip fetched into the temp profile)
// Exit code 1 if any capture came out blank, crashed or timed out.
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
    .on('error', (err) => { console.error(err.message); rmProfile(env.LUMINA_PREVIEWS_USERDATA); process.exit(1); })
    .on('close', (code) => { rmProfile(env.LUMINA_PREVIEWS_USERDATA); process.exit(code ?? 1); });
} else {
  run();
}

function run() {
  const { pathToFileURL } = require('url');
  const { app, BrowserWindow } = require('electron');
  const { BUILTIN_SCENES } = require('../src/main/scenes');
  const { normalizeEffects, parseGalleryEntry } = require('../src/main/scene');
  const { ytdlpPath } = require('../src/main/youtube');
  const { spawn, spawnSync } = require('child_process');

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

  // Mirrors the web branch of mediaPayload in src/main/main.js, and its youtube branch for a
  // downloaded video (the embed won't play from a file:// page, so youtube plays a fetched clip).
  function payloadFor(item, look, clip) {
    const effects = normalizeEffects(look);
    if (item.type === 'youtube') return { type: 'video', src: pathToFileURL(clip).href, volume: 0, fit: 'cover', effects };
    const optq = Object.entries(item.options || {}).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
    const kind = item.shaderPreset ? 'shader' : item.canvasPreset ? 'canvas' : null;
    const src = kind
      ? `${pathToFileURL(path.join(ROOT, 'src', 'renderer', kind, 'index.html')).href}?preset=${encodeURIComponent(item.shaderPreset || item.canvasPreset)}${optq}`
      : item.url;
    const p = { type: 'web', src, fit: 'cover', effects };
    if (item.shaderCode) p.shaderCode = item.shaderCode;
    return p;
  }

  // One hung or crashed scene must not stall the run. YouTube gets longer for the clip fetch.
  const SCENE_TIMEOUT_MS = 30000;
  const YOUTUBE_TIMEOUT_MS = 120000;

  // A 6 s low-res clip of a YouTube video, fetched by the bundled yt-dlp into its own folder in the
  // throwaway profile; still() deletes the folder (and stops yt-dlp) as soon as the scene is done.
  function fetchClip(videoId, job) {
    job.dir = fs.mkdtempSync(path.join(userData, 'clip-'));
    const out = path.join(job.dir, 'clip.mp4');
    return new Promise((resolve, reject) => {
      const p = job.proc = spawn(ytdlpPath(), ['--js-runtimes', 'node', '--no-playlist', '--no-part', '--no-warnings', '--quiet',
        // HLS only: ffmpeg can cut a section from it, while the plain https formats 403 or stall without yt-dlp's chunking.
        '-f', 'bv*[protocol^=m3u8][height<=480][vcodec^=avc1]/bv*[protocol^=m3u8][height<=480]', '--download-sections', '*30-36',
        '--ffmpeg-location', path.join(ROOT, 'bin'), '-o', out, `https://www.youtube.com/watch?v=${videoId}`],
      { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      let err = '';
      p.stderr.on('data', (d) => { err += d; });
      p.on('error', reject);
      p.on('close', (code) => (code === 0 && fs.existsSync(out) ? resolve(out)
        : reject(new Error(`yt-dlp exit ${code}: ${err.trim().split('\n').pop() || 'no clip'}`))));
    });
  }

  // yt-dlp runs ffmpeg as a child, so stop the whole tree before deleting the clip.
  // shortcut: a Ctrl+C mid-fetch can leave the clip in the temp profile if yt-dlp still holds it; dev-only, fine unless this runs unattended.
  function endClip(job) {
    if (job.proc && job.proc.exitCode === null) {
      try { spawnSync('taskkill', ['/pid', String(job.proc.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true }); } catch {}
    }
    if (job.dir) rmProfile(job.dir);
  }

  // nativeImage has no WebP encoder; Chromium's canvas does.
  function encode(enc, png, quality) {
    return enc.webContents.executeJavaScript(`(async () => {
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

  // One encoder window, made again after any failure in case that was what broke.
  let helper = null;
  async function encoder() {
    if (!helper) {
      helper = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
      await helper.loadURL('about:blank');
    }
    return helper;
  }

  // Widgets are left off on purpose: a frozen clock or "CPU 0%" in a thumbnail looks broken.
  async function render(win, enc, label, scene, file, job) {
    const clip = scene.item.type === 'youtube' ? await fetchClip(scene.item.videoId, job) : null;
    await win.loadFile(PAGE);
    win.webContents.send('wallpaper:play', payloadFor(scene.item, scene.look, clip));
    await sleep(4000);
    const png = (await win.webContents.capturePage()).toDataURL();
    const { webp, sd } = await encode(enc, png, 0.82);
    if (sd < 4) { console.log(`BLANK ${label} (luminance sd ${sd.toFixed(1)})`); return false; }
    let buf = Buffer.from(webp.split(',')[1], 'base64');
    if (buf.length > MAX_BYTES) buf = Buffer.from((await encode(enc, png, 0.7)).webp.split(',')[1], 'base64');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
    console.log(`wrote ${path.relative(process.cwd(), file).replace(/\\/g, '/')} (${(buf.length / 1024).toFixed(1)} KB)`);
    return true;
  }

  // Renders one scene to `file`; false if it was blank, crashed or timed out.
  async function still(label, scene, file) {
    const win = new BrowserWindow({ show: false, width: 1280, height: 720, useContentSize: true,
      webPreferences: { preload: PRELOAD, backgroundThrottling: false, offscreen: true } });
    const job = {};
    const limit = scene.item.type === 'youtube' ? YOUTUBE_TIMEOUT_MS : SCENE_TIMEOUT_MS;
    let timer, onGone;
    const watchdog = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timed out after ${limit / 1000} s`)), limit);
      onGone = (_e, d) => reject(new Error(`renderer gone (${d.reason})`));
      win.webContents.on('render-process-gone', onGone);
    });
    try {
      const enc = await Promise.race([encoder(), watchdog]);
      enc.webContents.on('render-process-gone', onGone);
      return await Promise.race([render(win, enc, label, scene, file, job), watchdog]);
    } catch (err) {
      console.log(`FAIL ${label} (${err.message})`);
      if (helper && !helper.isDestroyed()) helper.destroy();
      helper = null;
      return false;
    } finally {
      clearTimeout(timer);
      if (helper && !helper.isDestroyed()) helper.webContents.off('render-process-gone', onGone);
      win.destroy();
      endClip(job);
    }
  }

  async function builtins() {
    let ok = true;
    for (const s of BUILTIN_SCENES) ok = (await still(s.id, s, path.join(ROOT, 'assets', 'scenes', `${s.id}.webp`))) && ok;
    return ok;
  }

  async function gallery(dir) {
    const indexFile = path.join(dir, 'index.json');
    const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    const entries = Array.isArray(index.entries) ? index.entries : [];
    // Slugs already taken by existing preview URLs, so a new still never overwrites another entry's.
    const used = new Set(entries.map((e) => (/\/previews\/([^/]+)\.webp$/.exec((e && e.preview) || '') || [])[1]).filter(Boolean));
    const unique = (base) => { let s = base, i = 2; while (used.has(s)) s = `${base}-${i++}`; used.add(s); return s; };
    let ok = true;
    try {
      for (const raw of entries) {
        try {
          if (raw && raw.preview) continue;
          const e = parseGalleryEntry(raw);
          if (!e) { console.log(`skip ${JSON.stringify(raw).slice(0, 60)} (not a valid entry)`); continue; }
          // A visualizer is blank without live audio, and an online-source still would re-host someone's photo.
          if (e.item.type === 'viz' || e.item.type === 'online') { console.log(`skip ${e.name} (${e.item.type}: no still)`); continue; }
          const name = `${unique(slug(e.name))}.webp`;
          if (await still(e.name, e, path.join(dir, 'previews', name))) raw.preview = GALLERY_RAW + name;
          else ok = false;
        } catch (err) {
          console.log(`FAIL ${raw && raw.name} (${err.message})`);
          ok = false;
        }
      }
    } finally {
      fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');
    }
    return ok;
  }

  // Windows come and go per scene; without this Electron quits (exit 0) the moment none are open.
  app.on('window-all-closed', () => {});

  app.whenReady().then(async () => {
    let code = 1;
    try {
      const g = process.argv.indexOf('--gallery');
      const ok = g >= 0 ? await gallery(path.resolve(process.argv[g + 1] || '.')) : await builtins();
      code = ok ? 0 : 1;
    } catch (err) {
      console.error(err);
    }
    app.exit(code);
  });
}
