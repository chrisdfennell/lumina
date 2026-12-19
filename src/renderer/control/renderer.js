const api = window.lumina;

let state = { library: [], assignments: {}, displays: [], settings: {} };
const thumbCache = new Map(); // itemId -> dataURL (video frame grabs)

// ---------- helpers ----------
const $ = (sel) => document.querySelector(sel);
// Text is set via textContent so remote strings (video titles, yt-dlp errors,
// search-result names) can never inject markup into the privileged control UI.
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const itemById = (id) => state.library.find((i) => i.id === id);

// Per-monitor scaling options. Values are CSS object-fit keywords.
const FIT_OPTIONS = [
  { value: 'cover', label: 'Fill', hint: 'Cover the screen, crop overflow' },
  { value: 'contain', label: 'Fit', hint: 'Show the whole video (letterboxed)' },
  { value: 'fill', label: 'Stretch', hint: 'Stretch to fill (may distort)' },
  { value: 'none', label: 'Center', hint: 'Native size, centered' },
];

// action = { label, onClick } adds a button (e.g. Undo) and lets the toast take clicks.
function toast(msg, ms = 2200, action) {
  let t = $('.toast');
  if (!t) { t = el('div', 'toast'); t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.toggle('has-action', !!action);
  if (action) {
    const b = el('button', 'toast-action', action.label);
    b.onclick = () => { hide(); action.onClick(); };
    t.appendChild(b);
  }
  // A hidden toast is inert, so its action can't be reached with Tab.
  const hide = () => { t.classList.remove('show'); t.inert = true; };
  t.inert = false;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(hide, ms);
}

// Grab a representative frame from a video file for use as a thumbnail.
// The in-flight promise is cached (and failures cached as null) so re-renders
// during e.g. download-progress broadcasts don't spawn a fresh <video> decoder
// per card per tick.
const thumbInflight = new Map(); // itemId -> pending promise (thumbCache stays sync-readable for thumbFor)
function generateThumb(item) {
  if (thumbCache.has(item.id)) return Promise.resolve(thumbCache.get(item.id));
  if (thumbInflight.has(item.id)) return thumbInflight.get(item.id);
  const inflight = new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'metadata'; v.src = item.fileUrl;
    const done = (data) => { thumbCache.set(item.id, data || null); thumbInflight.delete(item.id); resolve(data); cleanup(); };
    const cleanup = () => { v.removeAttribute('src'); v.load(); };
    v.addEventListener('loadeddata', () => {
      try { v.currentTime = Math.min(1, (v.duration || 2) * 0.25); } catch { done(null); }
    });
    v.addEventListener('seeked', () => {
      try {
        const c = document.createElement('canvas');
        c.width = 320; c.height = Math.round(320 * (v.videoHeight / v.videoWidth || 0.5625));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        done(c.toDataURL('image/jpeg', 0.7));
      } catch { done(null); }
    });
    v.addEventListener('error', () => done(null));
    setTimeout(() => done(null), 5000);
  });
  thumbInflight.set(item.id, inflight); // dedupe concurrent callers
  return inflight;
}

function thumbFor(item) {
  if (item.type === 'youtube') return item.thumb;
  if (item.depth) return item.baseUrl || null;
  if (item.type === 'gif' || item.type === 'image') return item.fileUrl;
  return thumbCache.get(item.id) || null;
}

// ---------- rendering ----------
function render() {
  renderScenes();
  renderMonitors();
  renderLibrary();
  renderSettings();
  renderProfiles();
}

function renderProfiles() {
  const sel = $('#profile-select');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">— saved profiles —</option>';
  for (const name of (state.profiles || [])) {
    const o = el('option', null, name); o.value = name; sel.appendChild(o);
  }
  if ((state.profiles || []).includes(cur)) sel.value = cur;
  const has = !!sel.value;
  $('#profile-load').disabled = !has;
  $('#profile-delete').disabled = !has;
}

// ---------- scenes ----------
// Stable hue from a name, for user scenes that have no still.
const nameHue = (s) => [...(s || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;

// rowCategory: the category row this card sits in, whose label the meta line would repeat.
function sceneCard(view, rowCategory) {
  const sc = state.scenes;
  const card = el('div', 'card scene-card');
  const thumb = el('div', 'thumb');
  if (view.preview) {
    const img = el('img');
    img.loading = 'lazy'; img.alt = ''; img.src = view.preview; // the name sits right below
    thumb.appendChild(img);
  } else {
    thumb.classList.add('tint');
    thumb.style.setProperty('--hue', nameHue(view.name));
    thumb.appendChild(el('span', 'tint-name', view.name)).setAttribute('aria-hidden', 'true');
  }
  card.appendChild(thumb);

  const info = el('div', 'info');
  info.appendChild(el('div', 'name', view.name));
  const cat = (sc.categories.find(([id]) => id === view.category) || [])[1];
  const meta = view.season ? sc.seasons[view.season] : view.category !== rowCategory && cat;
  if (meta) info.appendChild(el('div', 'meta', meta));
  card.appendChild(info);

  const row = el('div', 'row');
  const apply = el('button', 'btn', 'Apply');
  apply.setAttribute('aria-label', `Apply ${view.name}`);
  apply.onclick = (e) => openSceneApplyMenu(e.currentTarget, { id: view.id });
  row.appendChild(apply);
  if (view.kind === 'user') {
    card.dataset.id = view.id;
    const more = el('button', 'btn scene-more', 'More');
    more.setAttribute('aria-label', `More for ${view.name}`);
    more.onclick = (e) => openSceneMoreMenu(e.currentTarget, card, view);
    row.appendChild(more);
  }
  card.appendChild(row);
  return card;
}

// ---------- your own scenes ----------
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function importToast(res) {
  const parts = [];
  if (res.added) parts.push(plural(res.added, 'preset'));
  if (res.scenesAdded) parts.push(plural(res.scenesAdded, 'scene'));
  toast(`Imported ${parts.join(' and ')}`);
}
async function importScenesAndPresets() {
  const res = await api.importItem();
  if (res && res.ok) { state = res.state; render(); importToast(res); }
  else if (res && res.error) toast(res.error, 4000);
}

// After a rebuild the card's old buttons are gone; focus the new ones.
const focusSceneMore = (id) =>
  [...document.querySelectorAll('#scenes .scene-card')].find((c) => c.dataset.id === id)
    ?.querySelector('.scene-more')?.focus({ preventScroll: true });

// Popover focus goes back to the button that opened it when Escape or a pick leaves it on nothing.
function returnFocusTo(anchor) {
  popoverOnClose = () => { if (document.activeElement === document.body) anchor.focus({ preventScroll: true }); };
}

// Save: pick the monitor (when there is more than one), then name the scene.
function openSceneSave(anchor) {
  const ds = state.displays;
  if (ds.length === 1) return openSceneSaveName(anchor, ds[0]);
  showPopover(anchor, 'Save the look of', ds.map((d) => ({
    label: `${d.label} · ${d.resolution}`, onClick: () => openSceneSaveName(anchor, d),
  })));
  $('#apply-menu button')?.focus({ preventScroll: true });
  returnFocusTo(anchor);
}
function openSceneSaveName(anchor, d) {
  showPopover(anchor, `New scene · ${d.label}`, []);
  const form = el('form', 'po-form');
  const input = el('input', 'po-input');
  input.placeholder = 'Name this scene'; input.maxLength = 60; input.spellcheck = false;
  input.setAttribute('aria-label', 'Scene name');
  form.append(input, el('button', 'btn', 'Save scene'));
  form.onsubmit = async (e) => {
    e.preventDefault();
    closePopover();
    let res;
    try { res = await api.saveScene(d.id, input.value); } catch { toast('Couldn’t save the scene.', 4000); return; }
    if (res && res.state) { state = res.state; render(); }
    if (res && res.ok) toast('Scene saved');
    else if (res && res.error) toast(res.error, 4000);
  };
  $('#apply-menu').appendChild(form);
  positionPopover(anchor);
  input.focus({ preventScroll: true });
  returnFocusTo(anchor);
}

function openSceneMoreMenu(anchor, card, view) {
  showPopover(anchor, view.name, [
    { label: 'Rename', onClick: () => renameSceneInline(card, view) },
    { label: 'Export…', onClick: () => exportUserScene(view) },
    { label: 'Delete', onClick: () => confirmSceneDelete(anchor, view) },
  ]);
  $('#apply-menu button')?.focus({ preventScroll: true });
  returnFocusTo(anchor);
}

function renameSceneInline(card, view) {
  const name = card.querySelector('.info .name');
  const input = el('input', 'scene-rename');
  input.value = view.name; input.maxLength = 60; input.spellcheck = false;
  input.setAttribute('aria-label', `Rename ${view.name}`);
  name.replaceWith(input);
  input.focus({ preventScroll: true }); input.select();
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const next = input.value.trim();
    if (!save || !next || next === view.name) {
      input.replaceWith(name);
      card.querySelector('.scene-more').focus({ preventScroll: true });
      return;
    }
    let res;
    try { res = await api.renameScene(view.id, next); } catch { res = { ok: false, error: 'Couldn’t rename the scene.' }; }
    if (res && res.state) { state = res.state; render(); }
    if (input.isConnected) input.replaceWith(name); // render() left the shelf as it was
    focusSceneMore(view.id);
    if (res && !res.ok && res.error) toast(res.error, 4000);
  };
  input.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault(); // the key must not reach the More button that gets focus next
    finish(e.key === 'Enter');
  };
  input.onblur = () => finish(true);
}

async function exportUserScene(view) {
  let res;
  try { res = await api.exportScene(view.id); } catch { toast('Couldn’t export the scene.', 4000); return; }
  if (res && res.ok) toast('Scene exported');
  else if (res && res.error) toast(res.error, 6000);
}

function confirmSceneDelete(anchor, view) {
  showPopover(anchor, `Delete “${view.name}”?`, [
    { label: 'Delete', onClick: () => deleteUserScene(view) },
    { label: 'Cancel', onClick: () => {} },
  ]);
  const p = $('#apply-menu');
  p.firstChild.className = 'po-msg'; // a question in sentence case, not a section label
  const [del, cancel] = p.querySelectorAll('button');
  del.classList.add('po-danger');
  cancel.focus({ preventScroll: true });
  returnFocusTo(anchor);
}

async function deleteUserScene(view) {
  let res;
  try { res = await api.deleteScene(view.id); } catch { toast('Couldn’t delete the scene.', 4000); return; }
  if (res && res.state) { state = res.state; render(); }
  if (res && res.ok) toast(`Deleted “${view.name}”`);
  else if (res && res.error) toast(res.error, 4000);
}

let scenesKey = '';
// Decided once per session at the first render: unfolded for a new user (empty library), folded otherwise,
// so a first Apply (which adds a library item) doesn't fold the shelf under the user's focus.
let scenesExpanded = null;
function renderScenes() {
  const sc = state.scenes;
  const wrap = $('#scenes');
  $('#scene-undo').hidden = !(sc && sc.undo);
  if (!sc) { wrap.innerHTML = ''; scenesKey = ''; return; }
  // Rebuild only when the shelf itself changed, so strip scroll and keyboard focus survive state pushes.
  if (scenesExpanded === null) scenesExpanded = state.library.length === 0;
  const showAll = scenesExpanded;
  const key = JSON.stringify([sc.builtin, sc.user, sc.inSeason, sc.categories, sc.seasons, showAll]);
  if (key === scenesKey) return;
  scenesKey = key;
  wrap.innerHTML = '';
  const rows = [['In season', sc.inSeason], ['Yours', sc.user],
    ...(showAll ? sc.categories.map(([id, label]) => [label, sc.builtin.filter((s) => s.category === id), id]) : [])];
  for (const [label, views, category] of rows) {
    if (!views.length) continue;
    const row = el('div', 'scene-row');
    const head = el('h3', 'scene-row-label', label);
    head.id = `scene-row-${wrap.children.length}`;
    const strip = el('div', 'scene-strip');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-labelledby', head.id);
    // Tabbing onto a half-hidden card scrolls it to the strip's start (a snap point; "nearest" snaps back).
    strip.addEventListener('focusin', (e) => {
      const r = e.target.closest('.card').getBoundingClientRect(), s = strip.getBoundingClientRect();
      if (r.left < s.left || r.right > s.right) strip.scrollLeft += r.left - s.left;
    });
    for (const v of views) strip.appendChild(sceneCard(v, category));
    row.append(head, strip);
    wrap.appendChild(row);
  }
  const toggle = el('button', 'scene-toggle', showAll ? 'Show fewer scenes' : 'Show all scenes');
  toggle.setAttribute('aria-expanded', String(showAll));
  toggle.onclick = () => {
    scenesExpanded = !scenesExpanded;
    renderScenes();
    $('#scenes .scene-toggle').focus({ preventScroll: true });
  };
  wrap.appendChild(toggle);
}

async function undoLastScene() {
  let res;
  try { res = await api.undoScene(); } catch { toast('Couldn’t undo the scene.', 4000); return; }
  if (!res || !res.ok) { toast('Nothing to undo'); return; }
  state = res.state; render();
  toast('Scene undone');
}

async function applySceneTo(target, displayId) {
  let res;
  try { res = await api.applyScene(target, displayId); } catch { toast('Couldn’t apply that scene.', 4000); return; }
  if (!res) return;
  if (res.state) { state = res.state; render(); }
  if (res.ok) toast('Scene applied', 8000, { label: 'Undo', onClick: undoLastScene });
  else if (res.error) toast(res.error, 4000);
}

// target: { id } for a shelf scene or { entry } for a gallery entry.
function openSceneApplyMenu(anchor, target) {
  if (state.displays.length === 1) return applySceneTo(target, state.displays[0].id);
  const opts = state.displays.map((d) => ({
    label: `${d.label} · ${d.resolution}`,
    onClick: () => applySceneTo(target, d.id),
  }));
  if (state.displays.length > 1) {
    opts.push({ label: 'All monitors', onClick: () => applySceneTo(target, 'all') });
  }
  showPopover(anchor, 'Apply to monitor', opts);
  $('#apply-menu button')?.focus({ preventScroll: true });
  returnFocusTo(anchor);
}

function renderMonitors() {
  const wrap = $('#monitors');
  wrap.innerHTML = '';
  $('#monitors-hint').textContent =
    state.displays.length > 1 ? `${state.displays.length} monitors detected` : '';

  for (const d of state.displays) {
    const card = el('div', 'monitor');
    const playlist = d.playlist && d.playlist.items.length ? d.playlist : null;
    const single = d.assignedItemId ? itemById(d.assignedItemId) : null;
    // Playlist takes precedence over a single assignment (matches the backend).
    const assigned = playlist ? itemById(playlist.items[0]) : single;
    const isActive = !!(playlist || single);
    const thumb = assigned ? thumbFor(assigned) : null;
    // Video thumbnails are generated lazily; refresh the monitor previews once
    // the frame grab is ready (otherwise they stay black on first load).
    if (!thumb && assigned && assigned.type === 'video') {
      generateThumb(assigned).then((d) => { if (d) renderMonitors(); });
    }

    const preview = el('div', 'preview');
    if (d.primary) preview.appendChild(el('span', 'badge-primary', 'Primary'));
    if (playlist) preview.appendChild(el('span', 'badge-playlist', `▦ ${playlist.items.length}`));
    if (thumb) {
      const img = el('img'); img.src = thumb; preview.appendChild(img);
    } else if (assigned) {
      preview.appendChild(el('span', 'none', assigned.type === 'video' ? '▶ video' : assigned.name));
    } else {
      preview.appendChild(el('span', 'none', 'No live wallpaper'));
    }
    card.appendChild(preview);

    const meta = el('div', 'meta');
    meta.appendChild(el('div', 'name', d.label));
    meta.appendChild(el('div', 'res', d.resolution));
    const assignedText = playlist
      ? (playlist.mode === 'schedule'
          ? `🕐 Schedule · ${playlist.items.length} items`
          : `🔁 Playlist · ${playlist.items.length} items · ${playlist.intervalSec}s${playlist.shuffle ? ' · shuffle' : ''}`)
      : single ? `▶ ${single.name}` : 'Standard wallpaper';
    meta.appendChild(el('div', 'assigned', assignedText));
    card.appendChild(meta);

    // Fit / scaling selector (only meaningful once something is assigned).
    const fitRow = el('div', 'fit-row');
    fitRow.appendChild(el('label', 'fit-label', 'Scaling'));
    const fitSel = el('select', 'fit-select');
    for (const opt of FIT_OPTIONS) {
      const o = el('option', null, opt.label);
      o.value = opt.value;
      o.title = opt.hint;
      if ((d.fit || 'cover') === opt.value) o.selected = true;
      fitSel.appendChild(o);
    }
    fitSel.disabled = !assigned;
    fitSel.onchange = async (e) => {
      state = await api.setFit(d.id, e.target.value);
      render();
      toast(`Scaling: ${FIT_OPTIONS.find((f) => f.value === e.target.value)?.label || e.target.value}`);
    };
    fitRow.appendChild(fitSel);
    card.appendChild(fitRow);

    // Row 1 — choose / clear the wallpaper.
    const row1 = el('div', 'actions');
    const setBtn = el('button', 'btn', 'Set');
    setBtn.onclick = (e) => openSetMenu(e.currentTarget, d.id);
    const clearBtn = el('button', 'btn', 'Clear');
    clearBtn.disabled = !isActive;
    clearBtn.onclick = async () => {
      if (playlist) state = await api.clearPlaylist(d.id);
      state = await api.clearAssignment(d.id);
      render();
    };
    row1.append(setBtn, clearBtn);

    // Row 2 — per-monitor configuration.
    const row2 = el('div', 'actions');
    const plBtn = el('button', 'btn', '▦ Playlist');
    plBtn.title = 'Playlist / slideshow — rotate multiple wallpapers';
    plBtn.classList.toggle('active', !!playlist);
    plBtn.onclick = (e) => openPlaylistPanel(e.currentTarget, d);
    const fxBtn = el('button', 'btn', '⚙ Effects');
    fxBtn.title = 'Brightness, blur, saturation, speed';
    fxBtn.disabled = !isActive;
    fxBtn.onclick = (e) => openEffectsPanel(e.currentTarget, d);
    row2.append(plBtn, fxBtn);

    // Row 3 — info widgets.
    const row3 = el('div', 'actions');
    const w = d.widgets || {};
    const wgBtn = el('button', 'btn', '🕐 Widgets');
    wgBtn.title = 'Clock, date, weather, and system stats overlay';
    wgBtn.disabled = !isActive;
    wgBtn.classList.toggle('active', !!(w.clock || w.date || w.weather || w.stats || w.graphs || w.nowplaying));
    wgBtn.onclick = (e) => openWidgetsPanel(e.currentTarget, d);
    row3.append(wgBtn);

    card.append(row1, row2, row3);

    wrap.appendChild(card);
  }
}

// Items that can be shared as a portable .lumina preset (no local file paths).
function isPortable(it) {
  if (it.type === 'viz' || it.type === 'youtube' || it.type === 'online') return true;
  if (it.type === 'web') return !!(it.shaderPreset || it.canvasPreset || /^https?:\/\//i.test(it.url || ''));
  if (it.type === 'image') return /^https?:\/\//i.test(it.src || '');
  return false;
}

let librarySearch = '';
function renderLibrary() {
  const grid = $('#library');
  grid.innerHTML = '';
  const q = librarySearch.trim().toLowerCase();
  const items = q ? state.library.filter((it) => (it.name || '').toLowerCase().includes(q)) : state.library;
  $('#library-empty').style.display = state.library.length ? 'none' : 'block';
  $('#library-empty').textContent = q && !items.length
    ? `No wallpapers match “${librarySearch.trim()}”.`
    : 'Nothing here yet. Pick a scene above, or drop a file to get started.';
  if (q && !items.length) $('#library-empty').style.display = 'block';

  for (const item of items) {
    const downloading = item.status === 'downloading';
    const errored = item.status === 'error';
    const card = el('div', 'card');

    const iconFor = (it) => it.type === 'online' ? '🌅' : it.type === 'folder' ? '📁' : it.type === 'viz' ? '🎵' : it.type === 'albumart' ? '🎶' : it.depth ? '🏔' : it.shaderPreset ? '✨'
      : it.canvasPreset ? '🎆' : it.type === 'web' ? '🌐' : it.type === 'video' ? '🎬' : it.type === 'urlvideo' ? '🎬' : it.type === 'youtube' ? '▶' : '🖼';
    const typeLabel = (it) => it.type === 'online' ? (it.provider === 'reddit' ? 'reddit' : 'wallhaven')
      : it.type === 'folder' ? 'folder' : it.type === 'viz' ? 'audio' : it.type === 'albumart' ? 'now playing' : it.depth ? '2.5D' : it.shaderPreset === 'custom' ? 'custom' : it.shaderPreset ? 'shader' : it.canvasPreset ? 'animation' : it.type === 'youtube' ? 'youtube' : it.type === 'urlvideo' ? 'video' : it.type;

    const thumb = el('div', 'thumb');
    const src = thumbFor(item);
    if (src) {
      const img = el('img'); img.src = src; thumb.appendChild(img);
    } else {
      thumb.appendChild(el('div', 'ph', iconFor(item)));
      if (item.type === 'video' || (item.type === 'urlvideo' && item.fileUrl)) generateThumb(item).then((d) => { if (d) renderLibrary(); });
    }
    thumb.appendChild(el('div', 'type', typeLabel(item)));
    if ((item.type === 'video' || item.type === 'youtube' || item.type === 'urlvideo') && !downloading && !errored) {
      const badge = el('div', 'play-badge'); badge.appendChild(el('span', '', '▶')); thumb.appendChild(badge);
    }

    // Download progress / error overlays for YouTube items.
    if (downloading) {
      const pct = Math.round(item.progress || 0);
      const ov = el('div', 'dl-overlay');
      ov.appendChild(el('div', 'dl-label', `Downloading… ${pct}%`));
      const bar = el('div', 'dl-bar');
      const fill = el('div', 'dl-fill'); fill.style.width = `${pct}%`;
      bar.appendChild(fill); ov.appendChild(bar);
      thumb.appendChild(ov);
    } else if (errored) {
      const ov = el('div', 'dl-overlay error');
      ov.appendChild(el('div', 'dl-label', 'Download failed'));
      ov.appendChild(el('div', 'dl-err', item.error || ''));
      thumb.appendChild(ov);
    }

    const remove = el('button', 'remove', '✕');
    remove.title = 'Remove';
    remove.onclick = async () => { state = await api.removeItem(item.id); render(); toast('Removed from library'); };
    thumb.appendChild(remove);
    card.appendChild(thumb);

    const info = el('div', 'info');
    info.appendChild(el('div', 'name', item.name));
    card.appendChild(info);

    const row = el('div', 'row');
    if (downloading) {
      const b = el('button', 'btn', 'Downloading…'); b.disabled = true; row.appendChild(b);
    } else if (errored) {
      const b = el('button', 'btn', 'Retry');
      b.onclick = async () => { state = await api.retryYouTube(item.id); render(); };
      row.appendChild(b);
    } else {
      const applyBtn = el('button', 'btn primary',
        state.displays.length > 1 ? 'Apply to…' : 'Set as wallpaper');
      applyBtn.onclick = (e) => {
        if (state.displays.length > 1) openApplyMenu(e.currentTarget, item.id);
        else applyTo(state.displays[0]?.id, item.id);
      };
      row.appendChild(applyBtn);

      const preset = item.shaderPreset || item.canvasPreset;
      if (item.shaderPreset === 'custom') {
        const cog = el('button', 'btn icon-btn', '⚙');
        cog.title = 'Edit shader code';
        cog.onclick = () => openShaderEditor(item);
        row.appendChild(cog);
      } else if (item.depth) {
        const cog = el('button', 'btn icon-btn', '⚙');
        cog.title = 'Depth options';
        cog.onclick = (e) => openDepthConfig(e.currentTarget, item);
        row.appendChild(cog);
      } else if (item.type === 'folder') {
        const cog = el('button', 'btn icon-btn', '⚙');
        cog.title = 'Slideshow options';
        cog.onclick = (e) => openFolderConfig(e.currentTarget, item);
        row.appendChild(cog);
      } else if (item.type === 'video' || ((item.type === 'youtube' || item.type === 'urlvideo') && item.localPath)) {
        const cog = el('button', 'btn icon-btn', '⚙');
        cog.title = 'Loop points (trim)';
        cog.onclick = (e) => openLoopConfig(e.currentTarget, item);
        row.appendChild(cog);
      } else if (preset && builtinOpts(item.shaderPreset ? 'shader' : 'canvas', preset).length) {
        const cog = el('button', 'btn icon-btn', '⚙');
        cog.title = 'Edit options';
        cog.onclick = (e) => openBuiltinConfig(e.currentTarget, item.shaderPreset ? 'shader' : 'canvas', preset, item);
        row.appendChild(cog);
      }

      if (isPortable(item)) {
        const share = el('button', 'btn icon-btn', '↗');
        share.title = 'Export as shareable preset';
        share.onclick = async () => {
          const res = await api.exportItem(item.id);
          if (res && res.ok) toast('Preset exported');
          else if (res && res.error) toast(res.error, 4000);
        };
        row.appendChild(share);
      }
    }
    card.appendChild(row);

    grid.appendChild(card);
  }
}

function setVolUI(v) {
  $('#volume').style.setProperty('--pct', `${v}%`);
  $('#vol-val').textContent = v === 0 ? 'Muted' : `${v}%`;
}
function renderSettings() {
  const vol = $('#volume');
  const v = Math.round((state.settings.volume ?? 0) * 100);
  vol.value = v;
  setVolUI(v);
  $('#autostart').checked = !!state.settings.autostart;
  $('#pause-fullscreen').checked = state.settings.pauseOnFullscreen !== false;
  $('#pause-battery').checked = !!state.settings.pauseOnBattery;
  $('#hotkeys').checked = state.settings.hotkeys !== false;
  $('#transition-style').value = state.settings.transitions === false ? 'none' : (state.settings.transitionStyle || 'fade');
  $('#span-mode').checked = !!state.settings.spanMode;
  $('#accent-sync').checked = !!state.settings.accentSync;
  $('#night-shift').checked = !!state.settings.nightShift;
  $('#weather-reactive').checked = !!state.settings.weatherReactive;
  $('#weather-location').value = state.settings.weatherLocation || '';
  $('#weather-loc-row').hidden = !state.settings.weatherReactive;
  $('#idle-pause').value = String(state.settings.idlePauseMin || 0);
  $('#max-fps').value = String(state.settings.maxFps || 0);
  $('#battery-saver').checked = !!state.settings.batterySaver;
  if (document.activeElement !== $('#pause-apps')) $('#pause-apps').value = (state.settings.pauseApps || []).join(', ');
  if (state.version) $('#app-version').textContent = 'v' + state.version;
}

// ---------- popovers ----------
let popoverOnClose = null;
function closePopover() {
  const p = $('#apply-menu');
  p.hidden = true; p.innerHTML = '';
  p.classList.remove('effects-panel', 'playlist-panel');
  document.removeEventListener('click', onDocClick, true);
  const cb = popoverOnClose; popoverOnClose = null;
  if (cb) cb();
}
function onDocClick(e) {
  if (!$('#apply-menu').contains(e.target)) closePopover();
}
function positionPopover(anchor) {
  const p = $('#apply-menu');
  const r = anchor.getBoundingClientRect();
  const pw = p.offsetWidth, ph = p.offsetHeight;
  let left = r.left, top = r.bottom + 6;
  if (left + pw > window.innerWidth - 10) left = window.innerWidth - pw - 10;
  if (top + ph > window.innerHeight - 10) top = r.top - ph - 6;
  p.style.left = `${Math.max(10, left)}px`;
  p.style.top = `${Math.max(10, top)}px`;
}
function showPopover(anchor, title, options) {
  const p = $('#apply-menu');
  p.innerHTML = '';
  p.appendChild(el('div', 'po-head', title));
  for (const opt of options) {
    const b = el('button');
    if (opt.dot) b.appendChild(el('span', 'dot'));
    b.appendChild(document.createTextNode(opt.label));
    b.onclick = () => { closePopover(); opt.onClick(); };
    p.appendChild(b);
  }
  p.hidden = false;
  positionPopover(anchor);
  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
}

// Effects sliders (brightness/saturation/blur/speed). Updates apply live to the
// wallpaper window; we deliberately don't re-render the control UI on each drag
// so the panel stays open.
const EFFECT_SLIDERS = [
  { key: 'brightness', label: 'Brightness', min: 0, max: 200, step: 1, unit: '%' },
  { key: 'saturation', label: 'Saturation', min: 0, max: 200, step: 1, unit: '%' },
  { key: 'blur', label: 'Blur', min: 0, max: 40, step: 1, unit: 'px' },
  { key: 'speed', label: 'Speed', min: 25, max: 200, step: 5, unit: '%' },
  { key: 'parallax', label: 'Mouse parallax (depth)', min: 0, max: 100, step: 5, unit: '%' },
  { key: 'audioReactive', label: 'Audio reactive (pulse to sound)', min: 0, max: 100, step: 5, unit: '%' },
  { key: 'kenBurns', label: 'Ken Burns motion (images)', min: 0, max: 100, step: 5, unit: '%' },
  { key: 'vignette', label: 'Vignette', min: 0, max: 100, step: 5, unit: '%' },
  { key: 'grain', label: 'Film grain', min: 0, max: 100, step: 5, unit: '%' },
  { key: 'overlayIntensity', label: 'Overlay intensity', min: 0, max: 100, step: 5, unit: '%' },
];
const DEFAULT_EFFECTS = { brightness: 100, saturation: 100, blur: 0, speed: 100, parallax: 0, audioReactive: 0, overlay: 'none', overlayIntensity: 50, vignette: 0, grain: 0, grade: 'none', kenBurns: 0 };
const OVERLAY_OPTIONS = [['none', 'None'], ['rain', '🌧 Rain'], ['snow', '❄ Snow'], ['fireflies', '🪰 Fireflies'], ['matrix', '💻 Matrix'],
  ['leaves', '🍂 Leaves'], ['sakura', '🌸 Sakura'], ['embers', '🔥 Embers'], ['stars', '🌠 Shooting stars']];
const GRADE_OPTIONS = [['none', 'None'], ['warm', '🔥 Warm'], ['cool', '❄ Cool'], ['noir', '🎬 Noir'], ['vintage', '📷 Vintage'], ['vibrant', '🌈 Vibrant']];

function openEffectsPanel(anchor, d) {
  const p = $('#apply-menu');
  p.innerHTML = '';
  p.classList.add('effects-panel');
  p.appendChild(el('div', 'po-head', `Effects · ${d.label}`));
  const eff = { ...DEFAULT_EFFECTS, ...(d.effects || {}) };

  // Overlay dropdown (particles/weather over the wallpaper).
  const ovRow = el('div', 'eff-row');
  const ovTop = el('div', 'eff-top');
  ovTop.appendChild(el('span', 'eff-label', 'Overlay'));
  ovRow.appendChild(ovTop);
  const ovSel = el('select', 'fit-select');
  for (const [val, label] of OVERLAY_OPTIONS) {
    const o = el('option', null, label); o.value = val;
    if ((eff.overlay || 'none') === val) o.selected = true;
    ovSel.appendChild(o);
  }
  ovSel.onchange = async (e) => {
    eff.overlay = e.target.value;
    d.effects = { ...(d.effects || DEFAULT_EFFECTS), overlay: e.target.value };
    state = await api.setEffects(d.id, { overlay: e.target.value });
  };
  ovRow.appendChild(ovSel);
  p.appendChild(ovRow);

  // Color-grade preset dropdown.
  const grRow = el('div', 'eff-row');
  const grTop = el('div', 'eff-top');
  grTop.appendChild(el('span', 'eff-label', 'Color grade'));
  grRow.appendChild(grTop);
  const grSel = el('select', 'fit-select');
  for (const [val, label] of GRADE_OPTIONS) {
    const o = el('option', null, label); o.value = val;
    if ((eff.grade || 'none') === val) o.selected = true;
    grSel.appendChild(o);
  }
  grSel.onchange = async (e) => {
    eff.grade = e.target.value;
    d.effects = { ...(d.effects || DEFAULT_EFFECTS), grade: e.target.value };
    state = await api.setEffects(d.id, { grade: e.target.value });
  };
  grRow.appendChild(grSel);
  p.appendChild(grRow);

  for (const s of EFFECT_SLIDERS) {
    const row = el('div', 'eff-row');
    const top = el('div', 'eff-top');
    top.appendChild(el('span', 'eff-label', s.label));
    const val = el('span', 'eff-val', `${eff[s.key]}${s.unit}`);
    top.appendChild(val);
    row.appendChild(top);
    const input = el('input', 'eff-range');
    input.type = 'range';
    input.min = s.min; input.max = s.max; input.step = s.step; input.value = eff[s.key];
    input.oninput = (e) => {
      const v = +e.target.value;
      val.textContent = `${v}${s.unit}`;
      d.effects = { ...(d.effects || DEFAULT_EFFECTS), [s.key]: v };
      // One in-flight IPC at a time (trailing-edge): a fast drag otherwise fires
      // dozens of full-state round trips whose replies can land out of order.
      pushEffect(d.id, s.key, v);
    };
    row.appendChild(input);
    p.appendChild(row);
  }

  const reset = el('button', 'eff-reset', 'Reset to defaults');
  reset.onclick = async () => {
    state = await api.setEffects(d.id, { ...DEFAULT_EFFECTS });
    closePopover();
    render();
  };
  p.appendChild(reset);

  p.hidden = false;
  positionPopover(anchor);
  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
}

// Info widgets editor (clock / date / weather / system stats).
// Coalesce slider drags: keep at most one effects:set invoke in flight per
// display and only send the latest values when it settles. The final state
// arrives via the normal state:changed broadcast.
const effectQueue = new Map(); // displayId -> { pending: {key:val}|null, busy }
async function pushEffect(displayId, key, value) {
  let q = effectQueue.get(displayId);
  if (!q) { q = { pending: null, busy: false }; effectQueue.set(displayId, q); }
  q.pending = { ...(q.pending || {}), [key]: value };
  if (q.busy) return;
  q.busy = true;
  try {
    while (q.pending) {
      const send = q.pending;
      q.pending = null;
      state = await api.setEffects(displayId, send);
    }
  } finally { q.busy = false; }
}

function openWidgetsPanel(anchor, d) {
  const p = $('#apply-menu');
  p.innerHTML = '';
  p.classList.add('effects-panel'); // reuse the scrollable panel styling
  p.appendChild(el('div', 'po-head', `Widgets · ${d.label}`));
  const w = {
    clock: false, seconds: false, date: false, weather: false, weatherLocation: '',
    stats: false, graphs: false, nowplaying: false, battery: false, net: false,
    countdown: false, countdownLabel: '', countdownTo: '',
    position: 'top-left', posX: 4, posY: 6, size: 100, opacity: 100, color: '#ffffff',
    ...(d.widgets || {}),
  };

  const apply = async () => { d.widgets = { ...w }; state = await api.setWidgets(d.id, { ...w }); };

  function build() {
  p.innerHTML = '';
  p.appendChild(el('div', 'po-head', `Widgets · ${d.label}`));

  const toggle = (key, label, indent, rebuild) => {
    const row = el('label', 'wg-row' + (indent ? ' wg-indent' : ''));
    const box = el('input'); box.type = 'checkbox'; box.checked = !!w[key];
    box.onchange = () => { w[key] = box.checked; apply(); if (rebuild) build(); };
    row.append(box, el('span', 'wg-label', label));
    return row;
  };
  p.appendChild(toggle('clock', 'Clock'));
  p.appendChild(toggle('seconds', 'Show seconds', true));
  p.appendChild(toggle('date', 'Date'));
  p.appendChild(toggle('countdown', 'Countdown', false, true));
  if (w.countdown) {
    const labIn = el('input', 'pl-int-input'); labIn.type = 'text';
    labIn.placeholder = 'Label (e.g. Vacation ✈)'; labIn.value = w.countdownLabel || '';
    labIn.maxLength = 30; labIn.style.width = '100%';
    labIn.onchange = () => { w.countdownLabel = labIn.value.trim(); apply(); };
    const toIn = el('input', 'pl-int-input'); toIn.type = 'datetime-local';
    toIn.value = w.countdownTo || ''; toIn.style.width = '100%';
    toIn.onchange = () => { w.countdownTo = toIn.value; apply(); };
    const wrap = el('div', 'wg-loc'); wrap.append(labIn, toIn);
    p.appendChild(wrap);
  }
  p.appendChild(toggle('stats', 'System stats (CPU / RAM / GPU)'));
  p.appendChild(toggle('graphs', 'CPU / RAM / GPU graphs'));
  p.appendChild(toggle('battery', 'Battery'));
  p.appendChild(toggle('net', 'Network speed (↓ / ↑)'));
  p.appendChild(toggle('nowplaying', 'Now playing (Spotify / media)'));
  p.appendChild(toggle('weather', 'Weather'));

  const locRow = el('div', 'wg-loc');
  const locIn = el('input', 'pl-int-input'); locIn.type = 'text';
  locIn.placeholder = 'Weather city (blank = auto-detect)'; locIn.value = w.weatherLocation || '';
  locIn.style.width = '100%';
  locIn.onchange = () => { w.weatherLocation = locIn.value.trim(); apply(); };
  locRow.appendChild(locIn);
  p.appendChild(locRow);

  const posRow = el('div', 'eff-row');
  const posTop = el('div', 'eff-top'); posTop.appendChild(el('span', 'eff-label', 'Position')); posRow.appendChild(posTop);
  const posSel = el('select', 'fit-select');
  for (const [val, label] of [['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right'], ['custom', 'Custom (X / Y)']]) {
    const o = el('option', null, label); o.value = val;
    if ((w.position || 'top-left') === val) o.selected = true;
    posSel.appendChild(o);
  }
  posSel.onchange = () => { w.position = posSel.value; apply(); build(); };
  posRow.appendChild(posSel);
  p.appendChild(posRow);

  // Theming: sliders share the effects-panel look; changes apply live.
  const slider = (key, label, min, max, unit) => {
    const row = el('div', 'eff-row');
    const top = el('div', 'eff-top');
    top.appendChild(el('span', 'eff-label', label));
    const val = el('span', 'eff-val', `${w[key]}${unit}`);
    top.appendChild(val); row.appendChild(top);
    const rng = el('input', 'eff-range'); rng.type = 'range';
    rng.min = min; rng.max = max; rng.step = 1; rng.value = w[key];
    rng.oninput = () => { w[key] = +rng.value; val.textContent = `${rng.value}${unit}`; apply(); };
    row.appendChild(rng);
    return row;
  };
  if (w.position === 'custom') {
    p.appendChild(slider('posX', 'Position X', 0, 95, '%'));
    p.appendChild(slider('posY', 'Position Y', 0, 95, '%'));
  }
  p.appendChild(slider('size', 'Size', 50, 200, '%'));
  p.appendChild(slider('opacity', 'Opacity', 30, 100, '%'));

  const colRow = el('div', 'eff-row');
  const colTop = el('div', 'eff-top'); colTop.appendChild(el('span', 'eff-label', 'Text color')); colRow.appendChild(colTop);
  const colIn = el('input', 'wg-color'); colIn.type = 'color'; colIn.value = w.color || '#ffffff';
  colIn.oninput = () => { w.color = colIn.value; apply(); };
  colRow.appendChild(colIn);
  p.appendChild(colRow);

  positionPopover(anchor);
  }

  build();
  p.hidden = false;
  popoverOnClose = render;
  positionPopover(anchor);
  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
}

// Playlist / schedule editor: pick library items to rotate on a timer OR switch
// by time of day.
function openPlaylistPanel(anchor, d) {
  const p = $('#apply-menu');
  p.classList.add('playlist-panel');

  const ready = state.library.filter(isReady);
  const pl = d.playlist || { items: [], intervalSec: 30, shuffle: false, mode: 'interval', times: {} };
  // Ordered list of selected ids — playlist order is user-chosen (drag to reorder).
  const readyIds = new Set(ready.map((it) => it.id));
  let order = pl.items.filter((id) => readyIds.has(id));
  const selected = new Set(order);
  let intervalSec = pl.intervalSec || 30;
  let shuffle = !!pl.shuffle;
  let mode = pl.mode === 'schedule' ? 'schedule' : 'interval';
  const times = { ...(pl.times || {}) };

  const apply = async () => {
    d.playlist = { items: order, intervalSec, shuffle, mode, times };
    state = await api.setPlaylist(d.id, { items: order, intervalSec, shuffle, mode, times });
  };

  function build() {
    p.innerHTML = '';
    p.appendChild(el('div', 'po-head', `Playlist · ${d.label}`));

    // Mode toggle: rotate on a timer vs switch by time of day.
    const modeRow = el('div', 'pl-mode');
    const mkMode = (val, label) => {
      const b = el('button', 'pl-mode-btn', label);
      if (mode === val) b.classList.add('active');
      b.onclick = () => { mode = val; apply(); build(); };
      return b;
    };
    modeRow.append(mkMode('interval', '🔁 Rotate'), mkMode('schedule', '🕐 By time of day'));
    p.appendChild(modeRow);

    if (mode === 'interval') {
      const ctrls = el('div', 'pl-ctrls');
      const intWrap = el('label', 'pl-int');
      intWrap.appendChild(el('span', '', 'Every'));
      const intInput = el('input', 'pl-int-input');
      intInput.type = 'number'; intInput.min = 5; intInput.max = 3600; intInput.step = 5; intInput.value = intervalSec;
      intInput.onchange = () => { intervalSec = Math.max(5, +intInput.value || 30); intInput.value = intervalSec; apply(); };
      intWrap.append(intInput, el('span', '', 'sec'));
      ctrls.appendChild(intWrap);
      const shufWrap = el('label', 'pl-shuffle');
      const shufBox = el('input'); shufBox.type = 'checkbox'; shufBox.checked = shuffle;
      shufBox.onchange = () => { shuffle = shufBox.checked; apply(); };
      shufWrap.append(shufBox, el('span', '', 'Shuffle'));
      ctrls.appendChild(shufWrap);
      p.appendChild(ctrls);
    } else {
      p.appendChild(el('div', 'pl-hint', 'Check items and set the time each should start. The most recent past time wins.'));
    }

    const list = el('div', 'pl-list');
    if (!ready.length) list.appendChild(el('div', 'pl-empty', 'Add media to your library first.'));

    const mkRow = (it, orderIdx) => {
      const row = el('div', 'pl-item');
      const inPlaylist = orderIdx >= 0;
      const box = el('input'); box.type = 'checkbox'; box.checked = inPlaylist;
      box.onchange = () => {
        if (box.checked) { if (!selected.has(it.id)) { selected.add(it.id); order.push(it.id); } }
        else { selected.delete(it.id); order = order.filter((id) => id !== it.id); }
        apply(); build(); // rebuild so the row moves between the ordered / unselected groups
      };
      row.appendChild(box);
      // Drag to reorder — only meaningful for playlist members rotating in order.
      if (inPlaylist && mode === 'interval') {
        const grip = el('span', 'pl-grip', '⠿');
        grip.title = 'Drag to reorder';
        row.appendChild(grip);
        row.draggable = true;
        row.addEventListener('dragstart', (e) => {
          row.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(orderIdx));
        });
        row.addEventListener('dragend', () => row.classList.remove('dragging'));
        row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('drag-over'); });
        row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          row.classList.remove('drag-over');
          const from = +e.dataTransfer.getData('text/plain');
          if (!Number.isInteger(from) || from === orderIdx) return;
          const [moved] = order.splice(from, 1);
          order.splice(orderIdx, 0, moved);
          apply(); build();
        });
      }
      const src = thumbFor(it);
      if (src) { const img = el('img', 'pl-thumb'); img.src = src; row.appendChild(img); }
      else row.appendChild(el('span', 'pl-thumb ph', it.shaderPreset ? '✨' : it.type === 'web' ? '🌐' : it.type === 'video' ? '🎬' : '🖼'));
      const name = el('span', 'pl-name', it.name);
      name.onclick = () => { box.checked = !box.checked; box.onchange(); };
      row.appendChild(name);
      if (mode === 'schedule' && inPlaylist) {
        const t = el('input', 'pl-time'); t.type = 'time'; t.value = times[it.id] || '08:00';
        if (!times[it.id]) { times[it.id] = t.value; }
        t.onchange = () => { times[it.id] = t.value; apply(); };
        row.appendChild(t);
      }
      list.appendChild(row);
    };

    // Playlist members first, in rotation order (draggable), then the rest.
    const byId2 = new Map(ready.map((it) => [it.id, it]));
    order.forEach((id, idx) => { const it = byId2.get(id); if (it) mkRow(it, idx); });
    for (const it of ready) if (!selected.has(it.id)) mkRow(it, -1);
    p.appendChild(list);

    const clear = el('button', 'eff-reset', mode === 'schedule' ? 'Clear schedule' : 'Clear playlist');
    clear.onclick = async () => { state = await api.clearPlaylist(d.id); closePopover(); };
    p.appendChild(clear);
    positionPopover(anchor);
  }

  build();
  p.hidden = false;
  popoverOnClose = render; // refresh the monitor card after editing
  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
}

async function applyTo(displayId, itemId) {
  if (!displayId) return;
  state = await api.assign(displayId, itemId);
  render();
  toast('Wallpaper applied');
}

function openApplyMenu(anchor, itemId) {
  const opts = state.displays.map((d) => ({
    label: `${d.label} · ${d.resolution}`,
    dot: d.assignedItemId === itemId,
    onClick: () => applyTo(d.id, itemId),
  }));
  if (state.displays.length > 1) {
    opts.push({ label: 'All monitors', onClick: () => applyTo('all', itemId) });
  }
  showPopover(anchor, 'Apply to monitor', opts);
}

const isReady = (item) => !(item.status && item.status !== 'ready');

function openSetMenu(anchor, displayId) {
  const ready = state.library.filter(isReady);
  if (!ready.length) { toast('Add some media first'); return; }
  const opts = ready.map((item) => ({
    label: `${item.type === 'youtube' ? '▶ ' : ''}${item.name}`,
    onClick: () => applyTo(displayId, item.id),
  }));
  showPopover(anchor, 'Choose media', opts);
}

// ---------- import ----------
async function addYouTube() {
  const input = $('#yt-input');
  const url = input.value.trim();
  if (!url) return;
  const res = await api.addVideo(url);
  if (!res.ok) { $('#import-error').textContent = res.error; return; }
  $('#import-error').textContent = '';
  input.value = '';
  state = res.state;
  render();
  toast('Downloading video…');
}

async function browse() {
  state = await api.addFilesDialog();
  render();
}

async function addWeb() {
  const input = $('#web-input');
  const url = input.value.trim();
  if (!url) return;
  const res = await api.addWeb(url);
  if (!res.ok) { $('#import-error').textContent = res.error; return; }
  $('#import-error').textContent = '';
  input.value = '';
  state = res.state;
  render();
  toast('Web wallpaper added');
}

// Per-preset configurable options. Shaders share a Speed option; canvas
// animations have their own (e.g. the bouncing logo's text).
const SHADER_SPEED = [{ key: 'speed', label: 'Speed', type: 'range', min: 25, max: 300, step: 5, def: 100, unit: '%' }];
const BUILTIN_OPTS = {
  dvd: [
    { key: 'text', label: 'Logo text', type: 'text', def: 'LUMINA' },
    { key: 'speed', label: 'Speed', type: 'range', min: 1, max: 12, step: 1, def: 4 },
  ],
  constellation: [
    { key: 'density', label: 'Density', type: 'range', min: 40, max: 220, step: 10, def: 120 },
    { key: 'hue', label: 'Color', type: 'hue', def: 210 },
  ],
  flowfield: [
    { key: 'density', label: 'Density', type: 'range', min: 150, max: 1100, step: 50, def: 650 },
    { key: 'palette', label: 'Palette', type: 'select', opts: [['rainbow', 'Rainbow'], ['cool', 'Cool'], ['warm', 'Warm'], ['mono', 'Mono']], def: 'rainbow' },
  ],
  bokeh: [{ key: 'hue', label: 'Color', type: 'hue', def: 260 }],
  fireworks: [{ key: 'rate', label: 'Frequency', type: 'range', min: 1, max: 10, step: 1, def: 5 }],
  gameoflife: [
    { key: 'cell', label: 'Cell size', type: 'range', min: 7, max: 24, step: 1, def: 11 },
    { key: 'hue', label: 'Color', type: 'hue', def: 160 },
    { key: 'speed', label: 'Speed', type: 'range', min: 1, max: 12, step: 1, def: 5 },
  ],
  rainglass: [{ key: 'intensity', label: 'Intensity', type: 'range', min: 1, max: 10, step: 1, def: 5 }],
  fireplace: [
    { key: 'intensity', label: 'Intensity', type: 'range', min: 1, max: 10, step: 1, def: 6 },
    { key: 'hue', label: 'Color', type: 'hue', def: 22 },
  ],
  stringlights: [
    { key: 'count', label: 'Bulbs per strand', type: 'range', min: 12, max: 40, step: 2, def: 24 },
    { key: 'palette', label: 'Palette', type: 'select', opts: [['classic', 'Classic'], ['warm', 'Warm white'], ['candy', 'Candy cane'], ['ice', 'Ice']], def: 'classic' },
  ],
  hexgrid: [
    { key: 'cell', label: 'Cell size', type: 'range', min: 18, max: 60, step: 1, def: 34 },
    { key: 'hue', label: 'Color', type: 'hue', def: 190 },
  ],
  circuit: [
    { key: 'density', label: 'Density', type: 'range', min: 1, max: 10, step: 1, def: 5 },
    { key: 'hue', label: 'Color', type: 'hue', def: 150 },
  ],
  lavalamp: [...SHADER_SPEED, { key: 'hue', label: 'Color', type: 'hue', def: 20 }],
  ink: [...SHADER_SPEED, { key: 'hue', label: 'Color', type: 'hue', def: 330 }],
  topo: [...SHADER_SPEED, { key: 'hue', label: 'Color', type: 'hue', def: 35 }],
  crt: [...SHADER_SPEED, { key: 'tint', label: 'Color', type: 'select', opts: [['green', 'Green'], ['amber', 'Amber'], ['white', 'White']], def: 'green' }],
};
const builtinOpts = (kind, preset) => BUILTIN_OPTS[preset] || (kind === 'shader' ? SHADER_SPEED : []);

// preset -> display title, harvested from the gallery cards at load.
const BUILTIN_TITLES = {};
function builtinPlayerURL(kind, preset, vals) {
  const base = kind === 'canvas' ? '../canvas/index.html' : '../shader/index.html';
  const q = Object.entries(vals).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
  return `${base}?preset=${encodeURIComponent(preset)}${q}`;
}

// Config popover for a built-in wallpaper — live preview + options. If `editItem`
// is given, it edits that library item; otherwise it adds a new one.
function openBuiltinConfig(anchor, kind, preset, editItem) {
  const schema = builtinOpts(kind, preset);
  const title = BUILTIN_TITLES[preset] || preset;
  const vals = {};
  schema.forEach((s) => { vals[s.key] = (editItem && editItem.options && editItem.options[s.key] != null) ? editItem.options[s.key] : s.def; });
  const p = $('#apply-menu');
  p.innerHTML = '';
  p.classList.add('effects-panel');
  p.appendChild(el('div', 'po-head', (editItem ? 'Edit · ' : '') + title));

  const prev = el('iframe', 'builtin-preview');
  prev.setAttribute('scrolling', 'no');
  const refreshPreview = () => { prev.src = builtinPlayerURL(kind, preset, vals); };
  p.appendChild(prev);

  for (const s of schema) {
    const row = el('div', 'eff-row');
    const top = el('div', 'eff-top');
    top.appendChild(el('span', 'eff-label', s.label));
    if (s.type === 'text') {
      row.appendChild(top);
      const inp = el('input', 'pl-int-input'); inp.type = 'text'; inp.value = vals[s.key]; inp.maxLength = 24; inp.style.width = '100%';
      inp.oninput = () => { vals[s.key] = inp.value; };
      inp.onchange = refreshPreview;
      row.appendChild(inp);
    } else if (s.type === 'select') {
      row.appendChild(top);
      const sel = el('select', 'fit-select');
      for (const [v, lab] of s.opts) { const o = el('option', null, lab); o.value = v; if (v === vals[s.key]) o.selected = true; sel.appendChild(o); }
      sel.onchange = () => { vals[s.key] = sel.value; refreshPreview(); };
      row.appendChild(sel);
    } else {
      const valEl = el('span', 'eff-val');
      if (s.type === 'hue') { valEl.className = 'hue-dot'; valEl.style.background = `hsl(${vals[s.key]},80%,60%)`; }
      else valEl.textContent = vals[s.key] + (s.unit || '');
      top.appendChild(valEl); row.appendChild(top);
      const inp = el('input', s.type === 'hue' ? 'eff-range hue-range' : 'eff-range');
      inp.type = 'range'; inp.min = s.type === 'hue' ? 0 : s.min; inp.max = s.type === 'hue' ? 360 : s.max; inp.step = s.step || 1; inp.value = vals[s.key];
      inp.oninput = () => {
        vals[s.key] = +inp.value;
        if (s.type === 'hue') valEl.style.background = `hsl(${inp.value},80%,60%)`;
        else valEl.textContent = inp.value + (s.unit || '');
      };
      inp.onchange = refreshPreview;
      row.appendChild(inp);
    }
    p.appendChild(row);
  }

  const btn = el('button', 'eff-reset add-builtin', editItem ? 'Update' : 'Add to library');
  btn.onclick = async () => {
    const name = (BUILTIN_TITLES[preset] || preset) + (vals.text ? ' · ' + String(vals.text).slice(0, 16) : '');
    if (editItem) state = await api.setOptions(editItem.id, vals, name);
    else state = await api.addBuiltin(kind, preset, vals);
    closePopover(); render(); toast(editItem ? 'Updated' : 'Wallpaper added');
  };
  p.appendChild(btn);

  p.hidden = false;
  refreshPreview();
  positionPopover(anchor);
  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
}

// Options popover for a 2.5D depth wallpaper: parallax strength + invert depth.
function openDepthConfig(anchor, item) {
  const vals = {
    strength: (item.options && item.options.strength) || 25,
    invert: !!(item.options && item.options.invert),
  };
  const p = $('#apply-menu');
  p.innerHTML = '';
  p.classList.add('effects-panel');
  p.appendChild(el('div', 'po-head', 'Depth · ' + (item.name || '')));

  const row = el('div', 'eff-row');
  const top = el('div', 'eff-top');
  top.appendChild(el('span', 'eff-label', 'Parallax strength'));
  const valEl = el('span', 'eff-val', vals.strength + '%');
  top.appendChild(valEl); row.appendChild(top);
  const rng = el('input', 'eff-range'); rng.type = 'range'; rng.min = 5; rng.max = 80; rng.step = 5; rng.value = vals.strength;
  rng.oninput = () => { vals.strength = +rng.value; valEl.textContent = rng.value + '%'; };
  row.appendChild(rng);
  p.appendChild(row);

  const inv = el('label', 'wg-row');
  const cb = el('input'); cb.type = 'checkbox'; cb.checked = vals.invert;
  cb.onchange = () => { vals.invert = cb.checked; };
  inv.appendChild(cb); inv.appendChild(el('span', 'wg-label', 'Invert depth (swap near / far)'));
  p.appendChild(inv);

  const gen = el('button', 'eff-reset add-builtin', item.depthMap ? '✨ Regenerate depth map (AI)' : '✨ Generate depth map (AI)');
  gen.onclick = () => { closePopover(); generateDepthFor(item); };
  p.appendChild(gen);

  const btn = el('button', 'eff-reset add-builtin', 'Update');
  btn.onclick = async () => { state = await api.setOptions(item.id, vals, item.name); closePopover(); render(); toast('Updated'); };
  p.appendChild(btn);

  p.hidden = false;
  positionPopover(anchor);
  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
}

// ---------- AI depth-map generation (MiDaS via the main process) ----------

// Decode + resize the base image and produce the model's normalized CHW tensor.
async function imageToTensor(fileUrl, size) {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('image failed to load')); img.src = fileUrl; });
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, size, size);
  const { data } = g.getImageData(0, 0, size, size);
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225]; // MiDaS small transform
  const px = size * size;
  const chw = new Float32Array(3 * px);
  for (let i = 0; i < px; i++) {
    for (let ch = 0; ch < 3; ch++) chw[ch * px + i] = (data[i * 4 + ch] / 255 - mean[ch]) / std[ch];
  }
  return chw;
}

let depthBusy = false;
async function generateDepthFor(item) {
  if (depthBusy) { toast('Already generating a depth map — one at a time.'); return; }
  depthBusy = true;
  toast('Generating depth map… (first use downloads a 64 MB model)', 6000);
  try {
    const chw = await imageToTensor(item.baseUrl, 256);
    const res = await api.generateDepth(item.id, chw);
    if (res && res.ok) { state = res.state; render(); toast('Depth map ready ✨'); }
    else if (res && res.error) toast('Depth generation failed: ' + res.error, 6000);
  } catch (err) {
    toast('Depth generation failed: ' + (err.message || err), 6000);
  } finally { depthBusy = false; }
}

api.onDepthProgress(({ pct }) => {
  if (pct < 100) toast(`Downloading depth model… ${pct}%`, 3000);
  else toast('Model downloaded — running depth estimation…', 4000);
});

// Loop points for a video: play only the [start, end) slice on repeat.
function openLoopConfig(anchor, item) {
  const o = item.options || {};
  const p = $('#apply-menu');
  p.innerHTML = '';
  p.classList.add('effects-panel');
  p.appendChild(el('div', 'po-head', 'Loop · ' + (item.name || '')));
  p.appendChild(el('div', 'pl-hint', 'Loop just the best part of the video. Times in seconds; leave End at 0 to play to the end.'));

  const mkRow = (label, val) => {
    const wrap = el('label', 'pl-int');
    wrap.appendChild(el('span', '', label));
    const inp = el('input', 'pl-int-input');
    inp.type = 'number'; inp.min = 0; inp.step = 0.5; inp.value = val;
    wrap.append(inp, el('span', '', 'sec'));
    p.appendChild(wrap);
    return inp;
  };
  const startIn = mkRow('Start', +o.loopStart || 0);
  const endIn = mkRow('End', +o.loopEnd || 0);

  const btn = el('button', 'eff-reset add-builtin', 'Update');
  btn.onclick = async () => {
    const loopStart = Math.max(0, +startIn.value || 0);
    let loopEnd = Math.max(0, +endIn.value || 0);
    if (loopEnd && loopEnd <= loopStart) { toast('End must be after Start'); return; }
    state = await api.setOptions(item.id, { ...o, loopStart, loopEnd }, item.name);
    closePopover(); render(); toast('Loop points updated');
  };
  p.appendChild(btn);

  p.hidden = false;
  positionPopover(anchor);
  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
}

// Options popover for a folder slideshow: rotation interval + shuffle.
function openFolderConfig(anchor, item) {
  const p = $('#apply-menu');
  p.innerHTML = '';
  p.classList.add('effects-panel');
  p.appendChild(el('div', 'po-head', 'Slideshow · ' + (item.name || '')));

  const intWrap = el('label', 'pl-int');
  intWrap.appendChild(el('span', '', 'Change every'));
  const intInput = el('input', 'pl-int-input');
  intInput.type = 'number'; intInput.min = 1; intInput.max = 1440; intInput.value = Math.round(item.intervalMin || 10);
  intWrap.append(intInput, el('span', '', 'min'));
  p.appendChild(intWrap);

  const shufWrap = el('label', 'wg-row');
  const shufBox = el('input'); shufBox.type = 'checkbox'; shufBox.checked = item.shuffle !== false;
  shufWrap.appendChild(shufBox); shufWrap.appendChild(el('span', 'wg-label', 'Shuffle (random order)'));
  p.appendChild(shufWrap);

  const btn = el('button', 'eff-reset add-builtin', 'Update');
  btn.onclick = async () => {
    state = await api.setFolderOpts(item.id, Math.max(1, +intInput.value || 10), shufBox.checked);
    closePopover(); render(); toast('Slideshow updated');
  };
  p.appendChild(btn);

  p.hidden = false;
  positionPopover(anchor);
  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
}

async function addOnline(provider, query, categories) {
  state = await api.addOnline(provider, query, categories);
  render();
  toast('Auto-rotating source added');
}

let searchCtx = null;
function closeSearch() { $('#search-modal').hidden = true; $('#search-grid').innerHTML = ''; searchCtx = null; }

function appendResults(results) {
  const grid = $('#search-grid');
  for (const r of results) {
    const cell = el('div', 'search-thumb');
    const img = el('img'); img.src = r.thumb; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    cell.appendChild(img);
    cell.appendChild(el('div', 'add-hint', '+ Add'));
    cell.onclick = async () => {
      cell.classList.add('added');
      cell.querySelector('.add-hint').textContent = '✓ Added';
      state = await api.addImageUrl(r.full, 'Online · ' + (r.title || 'image'));
    };
    grid.appendChild(cell);
  }
}

// Load the next page; called on open and again as the grid scrolls near bottom.
async function loadSearchPage() {
  const ctx = searchCtx;
  if (!ctx || ctx.loading || ctx.done) return;
  ctx.loading = true;
  const status = $('#search-status');
  if (ctx.firstLoad) status.textContent = 'Searching…';
  const res = await api.searchOnline(ctx.provider, ctx.query, ctx.cursor, ctx.sorting, ctx.categories);
  if (searchCtx !== ctx) return; // a newer search started
  ctx.loading = false;
  ctx.firstLoad = false;
  if (!res.ok) { status.textContent = 'Search failed: ' + res.error; ctx.done = true; return; }
  if (!ctx.total && !res.results.length) { status.textContent = 'No results — try a different term.'; ctx.done = true; return; }
  appendResults(res.results);
  ctx.total += res.results.length;
  ctx.cursor = res.next;
  if (res.next == null) ctx.done = true;
  status.textContent = `${ctx.total} loaded${ctx.done ? '' : ' · scroll for more'} — click any image to add it`;
  // If the first page didn't fill the grid, keep loading so scroll can trigger.
  const grid = $('#search-grid');
  if (!ctx.done && grid.scrollHeight <= grid.clientHeight + 40) loadSearchPage();
}

async function openSearch() {
  const query = $('#online-input').value.trim();
  const [provider, sorting, categories] = $('#online-src').value.split('|');
  $('#search-title').textContent = $('#online-src').selectedOptions[0].text + (query ? ' · ' + query : '');
  $('#search-grid').innerHTML = '';
  $('#search-modal').hidden = false;
  $('#search-rotate').onclick = () => { closeSearch(); addOnline(provider, query, categories); };
  searchCtx = { provider, query, sorting, categories, cursor: null, loading: false, done: false, total: 0, firstLoad: true };
  await loadSearchPage();
}

// drag & drop
const dz = $('#dropzone');
['dragenter', 'dragover'].forEach((ev) =>
  dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) =>
  dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));

// allow dropping anywhere in the window
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dz.classList.remove('drag');
  const paths = [];
  for (const f of e.dataTransfer.files) {
    const p = api.pathForFile ? api.pathForFile(f) : f.path;
    if (p) paths.push(p);
  }
  // also accept a dragged URL (e.g. a YouTube link)
  const text = e.dataTransfer.getData('text');
  if (paths.length) {
    state = await api.addFiles(paths);
    render();
    toast(`Added ${paths.length} item${paths.length > 1 ? 's' : ''}`);
  } else if (text && /youtu/.test(text)) {
    $('#yt-input').value = text;
    addYouTube();
  }
});

// ---------- wiring ----------
$('#btn-browse').onclick = browse;
$('#btn-yt').onclick = addYouTube;
$('#yt-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') addYouTube(); });
$('#yt-input').addEventListener('input', () => { $('#import-error').textContent = ''; });
$('#btn-web').onclick = addWeb;
$('#web-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') addWeb(); });
$('#web-input').addEventListener('input', () => { $('#import-error').textContent = ''; });
$('#btn-online').onclick = openSearch;
$('#online-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') openSearch(); });
$('#search-close').onclick = closeSearch;
$('#search-modal').addEventListener('click', (e) => { if (e.target.id === 'search-modal') closeSearch(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#search-modal').hidden) closeSearch(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#apply-menu').hidden) closePopover(); });
$('#scene-undo').onclick = undoLastScene;
$('#scene-save').onclick = (e) => openSceneSave(e.currentTarget);
$('#scene-import').onclick = importScenesAndPresets;
$('#search-grid').addEventListener('scroll', () => {
  const g = $('#search-grid');
  if (g.scrollTop + g.clientHeight >= g.scrollHeight - 320) loadSearchPage();
});
document.querySelectorAll('.shader-card[data-shader]').forEach((b) => {
  BUILTIN_TITLES[b.dataset.shader] = b.querySelector('.sc-name').textContent;
  b.addEventListener('click', () => openBuiltinConfig(b, 'shader', b.dataset.shader));
});
document.querySelectorAll('.shader-card[data-canvas]').forEach((b) => {
  BUILTIN_TITLES[b.dataset.canvas] = b.querySelector('.sc-name').textContent;
  b.addEventListener('click', () => openBuiltinConfig(b, 'canvas', b.dataset.canvas));
});
$('#btn-viz').onclick = async () => { state = await api.addViz('bars'); render(); toast('Audio visualizer added'); };
$('#btn-depth').onclick = async () => {
  const res = await api.addDepth();
  if (res && res.ok) {
    state = res.state; render(); toast('2.5D depth wallpaper added');
    // No depth map picked → auto-generate one with MiDaS.
    if (res.generatedId) {
      const item = itemById(res.generatedId);
      if (item) generateDepthFor(item);
    }
  }
};
$('#btn-folder').onclick = async () => {
  const res = await api.addFolder();
  if (res && res.ok) { state = res.state; render(); toast('Folder slideshow added'); }
  else if (res && res.error) toast(res.error, 4000);
};
$('#btn-albumart').onclick = async () => { state = await api.addAlbumArt(); render(); toast('Now Playing wallpaper added'); };

$('#library-search').addEventListener('input', (e) => { librarySearch = e.target.value; renderLibrary(); });
$('#library-import').onclick = importScenesAndPresets;

// ---------- Community gallery ----------
let gallery = null; // the last gallery:fetch result: { entries, categories }
let galleryFilter = 'all';
let galleryRequest = 0; // a fetch that resolves after close or reopen is dropped
function closeGallery() { $('#gallery-modal').hidden = true; $('#gallery-grid').innerHTML = ''; gallery = null; galleryRequest++; }

const GALLERY_FILTERS = { all: () => true, season: (e) => e.inSeason, video: (e) => e.item.type === 'youtube' };
const galleryMatch = (id) => GALLERY_FILTERS[id] || ((e) => e.category === id);

async function openGallery() {
  $('#gallery-modal').hidden = false;
  $('#gallery-grid').innerHTML = '';
  $('#gallery-toolbar').hidden = true;
  $('#gallery-search').value = '';
  galleryFilter = 'all';
  gallery = null;
  $('#gallery-status').textContent = 'Loading gallery…';
  const req = ++galleryRequest;
  const res = await api.fetchGallery();
  if (req !== galleryRequest) return;
  if (!res || !res.ok) { $('#gallery-status').textContent = (res && res.error) || 'Gallery unavailable.'; return; }
  if (!res.entries.length) { $('#gallery-status').textContent = 'The gallery is empty so far — share a preset via pull request!'; return; }
  gallery = res;
  // Like the scene shelf, a filter with nothing in it isn't offered.
  const chips = [['all', 'All'], ['season', 'In season'], ...(res.categories || []), ['video', 'Video loops']]
    .filter(([id]) => id === 'all' || res.entries.some(galleryMatch(id)));
  const wrap = $('#gallery-chips');
  wrap.innerHTML = '';
  wrap.hidden = chips.length === 1;
  for (const [id, label] of chips) {
    const chip = el('button', 'gallery-chip', label);
    chip.setAttribute('aria-pressed', String(id === galleryFilter));
    chip.onclick = () => {
      galleryFilter = id;
      for (const c of wrap.children) c.setAttribute('aria-pressed', String(c === chip));
      renderGallery();
    };
    wrap.appendChild(chip);
  }
  $('#gallery-toolbar').hidden = false;
  renderGallery();
}

function renderGallery() {
  if (!gallery) return;
  const q = $('#gallery-search').value.trim().toLowerCase();
  const match = galleryMatch(galleryFilter);
  const shown = gallery.entries.filter((e) => match(e)
    && (!q || [e.name, e.description, e.author].some((t) => t.toLowerCase().includes(q))));
  const grid = $('#gallery-grid');
  grid.innerHTML = '';
  grid.scrollTop = 0;
  $('#gallery-status').textContent = shown.length ? '' : 'No entries match.';
  for (const entry of shown) grid.appendChild(galleryCard(entry));
}

// Every string here comes from the remote index: textContent only (el()).
function galleryCard(entry) {
  const card = el('div', 'gallery-card');
  const prev = el('div', 'gallery-preview');
  const src = entry.preview || entry.item.thumb; // a video loop without a still shows its YouTube thumbnail
  if (src) {
    const img = el('img'); img.src = src; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    prev.appendChild(img);
  } else { // no still: a flat panel tinted from the name, like a user scene's card
    prev.classList.add('tint');
    prev.style.setProperty('--hue', nameHue(entry.name));
    prev.appendChild(el('span', 'tint-name', entry.name)).setAttribute('aria-hidden', 'true');
  }
  card.appendChild(prev);
  const info = el('div', 'gallery-info');
  info.appendChild(el('div', 'name', entry.name));
  if (entry.author) info.appendChild(el('div', 'gallery-author', 'by ' + entry.author));
  const cat = (gallery.categories || []).find(([id]) => id === entry.category);
  const meta = [cat && cat[1], entry.season && state.scenes?.seasons?.[entry.season]].filter(Boolean).join(' · ');
  if (meta) info.appendChild(el('div', 'gallery-meta', meta));
  if (entry.description) info.appendChild(el('div', 'gallery-desc', entry.description));
  if (entry.credit) {
    const c = entry.credit;
    const who = [c.name, c.license].filter(Boolean).join(', ') || 'source';
    const credit = el('button', 'gallery-credit', `${entry.item.type === 'youtube' ? 'Video' : 'Credit'}: ${who}`);
    credit.title = c.url; // https only (parseGalleryEntry)
    credit.onclick = () => api.openExternal(c.url);
    info.appendChild(credit);
  }
  const actions = el('div', 'gallery-actions');
  const install = el('button', 'btn primary', 'Add to library');
  install.onclick = async () => {
    install.disabled = true;
    const r = await api.installGalleryItem(entry.item);
    if (r && r.ok) { state = r.state; render(); toast(`Added “${entry.name}”`); }
    else { install.disabled = false; if (r && r.error) toast(r.error, 4000); }
  };
  actions.appendChild(install);
  if (entry.scene) {
    const apply = el('button', 'btn', 'Apply');
    apply.setAttribute('aria-label', `Apply ${entry.name}`);
    apply.onclick = (e) => openSceneApplyMenu(e.currentTarget, { entry: entry.raw });
    actions.appendChild(apply);
  }
  info.appendChild(actions);
  card.appendChild(info);
  return card;
}
$('#gallery-search').addEventListener('input', renderGallery);
$('#library-gallery').onclick = openGallery;
$('#gallery-close').onclick = closeGallery;

// ---------- Custom GLSL shader editor ----------
const STARTER_SHADER = `void main(){
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  vec2 p = (gl_FragCoord.xy * 2.0 - u_res.xy) / u_res.y;
  float t = u_time * 0.3;
  float n = fbm(p * 2.0 + vec2(t, -t));
  vec3 col = 0.5 + 0.5 * cos(vec3(0.0, 2.0, 4.0) + n * 4.0 + t);
  col *= 0.55 + 0.45 * uv.y;
  gl_FragColor = vec4(col, 1.0);
}`;

let editorItem = null;
let editorDebounce = null;

function openShaderEditor(editItem) {
  editorItem = editItem || null;
  $('#editor-title').textContent = editItem ? 'Edit shader' : 'Custom shader';
  $('#editor-code').value = (editItem && editItem.shaderCode) || STARTER_SHADER;
  $('#editor-name').value = editItem ? (editItem.name || '') : '';
  const status = $('#editor-status'); status.textContent = ''; status.className = 'editor-status';
  $('#shader-editor').hidden = false;
  // The preview requests its source once loaded (lumina:shaderRequest below).
  $('#editor-preview').src = '../shader/index.html?preset=custom';
}
function closeShaderEditor() {
  $('#shader-editor').hidden = true;
  $('#editor-preview').src = 'about:blank';
  editorItem = null;
}
function pushEditorSource() {
  const w = $('#editor-preview').contentWindow;
  if (w) w.postMessage({ type: 'lumina:shaderSource', code: $('#editor-code').value }, '*');
}

$('#btn-custom-shader').onclick = () => openShaderEditor(null);
$('#editor-close').onclick = closeShaderEditor;
$('#shader-editor').addEventListener('click', (e) => { if (e.target.id === 'shader-editor') closeShaderEditor(); });
$('#editor-code').addEventListener('input', () => { clearTimeout(editorDebounce); editorDebounce = setTimeout(pushEditorSource, 250); });
$('#editor-code').addEventListener('keydown', (e) => {
  if (e.key === 'Tab') { // insert two spaces instead of leaving the textarea
    e.preventDefault();
    const t = e.target, s = t.selectionStart, end = t.selectionEnd;
    t.value = t.value.slice(0, s) + '  ' + t.value.slice(end);
    t.selectionStart = t.selectionEnd = s + 2;
  }
});
$('#editor-save').onclick = async () => {
  const name = $('#editor-name').value.trim() || 'Custom shader';
  state = await api.saveShaderCode(editorItem ? editorItem.id : null, name, $('#editor-code').value);
  const wasEdit = !!editorItem;
  closeShaderEditor();
  render();
  toast(wasEdit ? 'Shader updated' : 'Shader saved to library');
};

// Messages from the editor's preview iframe: source request + compile status.
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || typeof d !== 'object' || $('#shader-editor').hidden) return;
  if (d.type === 'lumina:shaderRequest') {
    pushEditorSource();
  } else if (d.type === 'lumina:shaderStatus') {
    const s = $('#editor-status');
    if (d.log) { s.textContent = d.log.trim(); s.className = 'editor-status err'; }
    else { s.textContent = 'Compiled ✓'; s.className = 'editor-status ok'; }
  }
});

$('#volume').addEventListener('input', (e) => setVolUI(+e.target.value));
$('#volume').addEventListener('change', async (e) => {
  state = await api.setSettings({ volume: +e.target.value / 100 });
});
$('#autostart').addEventListener('change', async (e) => {
  state = await api.setSettings({ autostart: e.target.checked });
  toast(e.target.checked ? 'Will start with Windows' : 'Autostart disabled');
});
$('#pause-fullscreen').addEventListener('change', async (e) => {
  state = await api.setSettings({ pauseOnFullscreen: e.target.checked });
  toast(e.target.checked ? 'Will pause behind fullscreen apps' : 'Fullscreen pause off');
});
$('#pause-battery').addEventListener('change', async (e) => {
  state = await api.setSettings({ pauseOnBattery: e.target.checked });
  toast(e.target.checked ? 'Will pause on battery' : 'Battery pause off');
});
$('#hotkeys').addEventListener('change', async (e) => {
  state = await api.setSettings({ hotkeys: e.target.checked });
  toast(e.target.checked ? 'Global hotkeys on' : 'Global hotkeys off');
});
$('#transition-style').addEventListener('change', async (e) => {
  const style = e.target.value;
  // `transitions` stays the legacy master toggle; the style rides alongside it.
  state = await api.setSettings({ transitions: style !== 'none', transitionStyle: style });
  toast(style === 'none' ? 'Transitions off' : `Transition: ${e.target.selectedOptions[0].textContent}`);
});
$('#accent-sync').addEventListener('change', async (e) => {
  state = await api.setSettings({ accentSync: e.target.checked });
  toast(e.target.checked
    ? 'Accent color now follows your wallpaper (drawn wallpapers only)'
    : 'Accent sync off — your original color is restored', 3500);
});
$('#span-mode').addEventListener('change', async (e) => {
  state = await api.setSettings({ spanMode: e.target.checked });
  render();
  toast(e.target.checked ? 'Spanning across all monitors' : 'Per-monitor wallpapers');
});
$('#night-shift').addEventListener('change', async (e) => {
  state = await api.setSettings({ nightShift: e.target.checked });
  toast(e.target.checked ? 'Night shift on' : 'Night shift off');
});
$('#weather-reactive').addEventListener('change', async (e) => {
  $('#weather-loc-row').hidden = !e.target.checked;
  state = await api.setSettings({ weatherReactive: e.target.checked });
  toast(e.target.checked ? 'Weather-reactive on' : 'Weather-reactive off');
});
$('#weather-location').addEventListener('change', async (e) => {
  state = await api.setSettings({ weatherLocation: e.target.value.trim() });
});
$('#idle-pause').addEventListener('change', async (e) => {
  state = await api.setSettings({ idlePauseMin: +e.target.value });
  toast(+e.target.value ? `Pause after ${e.target.value} min idle` : 'Idle pause off');
});
$('#max-fps').addEventListener('change', async (e) => {
  state = await api.setSettings({ maxFps: +e.target.value });
  toast(+e.target.value ? `Wallpaper FPS capped at ${e.target.value}` : 'FPS uncapped');
});
$('#battery-saver').addEventListener('change', async (e) => {
  state = await api.setSettings({ batterySaver: e.target.checked });
  toast(e.target.checked ? 'Battery saver on' : 'Battery saver off');
});
$('#pause-apps').addEventListener('change', async (e) => {
  const apps = e.target.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  state = await api.setSettings({ pauseApps: apps });
  toast(apps.length ? `Pausing for ${apps.length} app${apps.length === 1 ? '' : 's'}` : 'App pause rules cleared');
});

// ---- Profiles ----
$('#profile-select').addEventListener('change', () => {
  const has = !!$('#profile-select').value;
  $('#profile-load').disabled = !has;
  $('#profile-delete').disabled = !has;
});
$('#profile-save').onclick = async () => {
  const name = $('#profile-name').value.trim();
  if (!name) { toast('Enter a profile name'); return; }
  state = await api.saveProfile(name);
  $('#profile-name').value = '';
  render();
  $('#profile-select').value = name;
  toast('Profile saved: ' + name);
};
$('#profile-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#profile-save').click(); });
$('#profile-load').onclick = async () => {
  const name = $('#profile-select').value;
  if (!name) return;
  state = await api.loadProfile(name);
  render();
  toast('Loaded profile: ' + name);
};
$('#profile-delete').onclick = async () => {
  const name = $('#profile-select').value;
  if (!name) return;
  state = await api.deleteProfile(name);
  render();
  toast('Deleted profile: ' + name);
};
$('#profile-export').onclick = async () => {
  const res = await api.exportConfig();
  if (res && res.ok) toast('Config exported');
};
$('#profile-import').onclick = async () => {
  const res = await api.importConfig();
  if (res && res.ok) { state = res.state; render(); toast('Config imported'); }
  else if (res && res.error) toast('Import failed: ' + res.error);
};

$('#app-version').onclick = () => api.checkForUpdates();
$('#check-updates').onclick = () => api.checkForUpdates();

$('#btn-min').onclick = () => api.minimize();
$('#btn-tray').onclick = () => api.hide();
$('#btn-close').onclick = () => api.close();

api.onStateChanged((s) => { state = s; render(); });

api.onUpdate((kind, p) => {
  if (kind === 'checking') toast('Checking for updates…');
  else if (kind === 'available') toast(`Downloading update ${p?.version || ''}…`);
  else if (kind === 'progress') toast(`Downloading update… ${p?.percent || 0}%`);
  else if (kind === 'ready') toast(`Update ${p?.version || ''} ready — restart to apply`, 6000);
  else if (kind === 'none') toast('You’re on the latest version');
  else if (kind === 'error') toast(`Update failed: ${p?.message || 'unknown error'}`, 6000);
});

// init
(async () => {
  state = await api.getState();
  render();
})();
