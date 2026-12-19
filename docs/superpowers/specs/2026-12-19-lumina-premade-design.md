# Lumina: premade scenes, new effects, starter shelf, bigger gallery, seasonal packs

Date: 2026-12-19. Approved direction: Chris ("C, go").

## Why

Lumina can do a lot (13 shaders, 7 canvas animations, 8 particle overlays, color grades, widgets), but a new
install opens to an **empty library** and every look has to be assembled by hand from separate menus. Chris
wants Lumina to feel full out of the box: open it, see good-looking wallpapers ready to click, and keep finding
new ones without waiting for a release.

Success: a fresh install shows a shelf of ready scenes on first launch, offline; one click puts a finished look on
a monitor; the gallery keeps growing without app releases; the shelf changes with the season.

## Goals

1. **Scenes**: a scene is a finished look = one wallpaper item + that monitor's look settings (effects: overlay,
   overlay intensity, grade, vignette, grain, brightness, saturation, blur, speed, parallax, audioReactive,
   kenBurns) + optional widgets. Applying a scene to a monitor sets all of that in one click.
2. **Starter shelf**: about 20 built-in scenes, shipped inside the app, shown in a new **Scenes** view and offered
   on first launch (library empty) so nothing is empty on day one. Works offline.
3. **New effects** written from scratch (no third-party assets), so scenes have more to work with:
   - shaders: `ocean` (rolling swells at dusk), `lavalamp`, `ink` (ink blooming in water), `topo` (animated
     topographic contour lines), `crt` (retro terminal scanlines and glow), `pines` (aurora over a pine-forest
     silhouette);
   - canvas animations: `fireplace`, `stringlights` (warm holiday bulbs that twinkle), `hexgrid` (gaming/tech
     pulse), `circuit` (traces lighting up).
   Each takes the same options style as the existing ones (colors, speed, density) and respects `u_audio`/
   audio-reactive and the FPS cap like its siblings.
4. **Bigger gallery**: `chrisdfennell/lumina-gallery` grows to 30+ entries, each with a real preview image, a
   category and (where it applies) a season. The in-app Gallery gets category filters and search. Gallery entries
   may be scenes (item + look), not just items.
5. **Video loops on demand**: gallery entries may point at video loops by **link to the original source** (YouTube/
   Vimeo/the creator's own page), played or downloaded through Lumina's existing online-video path (`yt-dlp`) only
   when clicked. We never re-host video files: most free stock sites forbid re-hosting and the repo is public. Each
   such entry credits its creator and source URL.
6. **Seasonal packs**: scenes and gallery entries can carry a season; the Scenes view shows an "In season" row
   first, picked by today's date. Seasons: winter (Dec 1 - Feb 28/29, with a holiday sub-pack Dec 1 - Jan 6),
   Valentine's (Feb 1 - 14), spring (Mar - May), summer (Jun - Aug), fall (Sep - Nov, with Halloween Oct 1 - 31).
   Built-in seasonal scenes ship in the app; more come through the gallery.

7. **Your own scenes** (Chris, 2026-12-19: "yes"): a "Save this monitor's look as a scene" action (current item +
   that monitor's effects + its switched-on widget flags, named by the user) stored with the user's data and shown
   in the Scenes view under "Yours"; user scenes can be renamed and deleted (built-ins can't). Export a scene as a
   `.lumina` file (`lumina: 'scene'`), and importing a scene file adds it to "Yours" (it does not apply it). Local
   files can't be exported, same rule as presets today. Existing `wallpaper-preset` files keep importing as items.

## Vibes for the content (my call)

Cozy, gaming/tech, nature, space, holiday. Starter shelf: roughly 4 per vibe. Examples:
- Cozy: "Rainy city night" (rain on glass + rain overlay + cool grade + clock), "Cabin fire" (fireplace + embers +
  warm grade + vignette), "Lava lamp lounge".
- Gaming/tech: "Synthwave drive" (synthwave + audio-reactive), "Hex grid", "Green terminal" (crt + matrix overlay),
  "Circuit".
- Nature: "Ocean dusk", "Northern pines" (pines + snow), "Topo map", "Ink garden".
- Space: "Deep nebula + shooting stars", "Warp", "Starfield calm", "Constellation".
- Holiday/winter: "String lights" (stringlights + snow), "Snowy pines", "Fireworks new year" (Dec 31 - Jan 1 only
  in "In season", always available in the shelf).

## Approaches considered

- A. Everything built into the app: offline and simple, but every new scene needs a release and video would bloat
  the installer.
- B. Everything in the online gallery: grows without releases, but offline is empty again and new effects (code)
  can't live there anyway.
- **C. Mix (chosen by Chris)**: effects, ~20 starter scenes and the built-in seasonal scenes ship in the app; the
  long tail, previews, categories and video-loop links live in the gallery.

## Decided

- **Look settings are per monitor today** (`effects[displayId]`, `widgets[displayId]` in `lumina-config.json`).
  A scene does not move them onto items. Applying a scene to a monitor: add the scene's item to the library if an
  identical one isn't there (match by type + preset/url + options), assign it, and replace that monitor's effects
  with the scene's look (missing fields = defaults). Widgets: only when the scene has a widgets block, and then only
  the widget flags it names are switched on; the user's other widget settings (location, colors, position) stay.
  After applying, an **Undo** action restores that monitor's previous assignment, effects and widgets.
- Span mode: applying a scene while span mode is on applies it to the span (`'span'` key) like other assignments.
- **Scene format** (shared by built-ins, gallery and `.lumina` files):
  `{ lumina: 'scene', version: 1, name, category, season?, credit?, item: <exportable item>, look?: {effects},
  widgets?: {flag: true, ...} }`. The `item` uses the existing exportable-item format. `look` and `widgets` are
  sanitized through the existing normalizers (`normalizeEffects`-style clamping, `OVERLAY_TYPES`,
  `GRADE_PRESETS`); unknown keys are dropped.
- Gallery `index.json` stays backward compatible: existing entries (`name, author, description, preview, item`)
  keep working; new optional fields `category`, `season`, `look`, `widgets`, `credit`. Old app versions ignore them.
- Custom GLSL in any scene/gallery entry still goes through the existing confirm-before-import.
- Built-in scenes live in one data file in the app (e.g. `src/main/scenes.js`), not scattered through UI code.
- Previews: built-in scenes show a live mini preview or a bundled small still (my call: small `.webp` stills,
  ~20-40 KB each, rendered from Lumina itself); gallery previews are images hosted in the gallery repo, rendered
  from Lumina itself, never pulled from elsewhere.
- Copy and UI in the control window follow the existing style; the Scenes view must look designed, not stock
  (Chris's standing rule: no AI-template look). No emoji as UI decoration in the new view.
- Offline: the Scenes view and first-launch shelf never depend on the network; the gallery shows a plain
  message when unreachable (as today).

## Settled after the builder check (Vickie's calls, Chris can overrule)

- **Video loops stream, they don't download.** A video-loop entry is the existing `youtube` item type (videoId +
  url), so it fits the scene format inline and the existing "identical item" match (type + videoId). Only YouTube
  links in this round; no new item type, no download-then-apply flow.
- **Who picks the loops:** the builder picks them, only YouTube videos the uploader published under the
  Creative Commons (CC BY) license, each credited (`credit: { name, url, license: 'CC BY' }`). Chris sees the list
  in the gallery PR before it goes live.
- **Previews:** part of the work. A dev-only script (`scripts/render-previews.js`, not shipped) loads each scene in
  a hidden Electron window on this PC's GPU, waits for it to settle, and saves a `.webp` still with
  `capturePage()`. Built-in stills go in `assets/scenes/`; gallery previews go into the gallery PR.
- **Gallery:** the builder opens a PR against `chrisdfennell/lumina-gallery` (Chris merges it). `index.json` keeps
  `{ entries: [...] }`; each entry adds only the optional fields listed above.
- **Seasons that overlap** show as one "In season" row, narrowest window first (fireworks, then holiday, then
  winter).
- **Apply target:** the monitor selected in the control window, with an "All monitors" choice like the existing
  assign menu.

## Non-goals

- No account system, ratings, uploads from inside the app, or a hosted backend; contributions stay PRs to
  `lumina-gallery`.
- No bundled video files, no copyrighted or re-hosted media, no third-party shader code pasted in.
- No change to how existing per-monitor settings work beyond the scene apply/undo.

## Anti-goals

- Shelf entries that look broken or blank on some GPUs: every built-in effect must render on the integrated-GPU
  path the existing shaders already support, and respect the FPS cap and battery saver.
- Applying a scene silently wiping a user's carefully set widgets: only named widget flags turn on; Undo exists.
- A gallery that breaks old installs.

## Left to the builder

- Exact shader/animation code and their option ranges; exact scene list and names within the vibes above.
- Where the Scenes view sits in the control window (tab vs. section) and its layout, within the existing UI style.
- How first launch offers the shelf (e.g. the empty library shows the Scenes view) as long as nothing is added to
  the library without a click.
- Tests: Lumina has no test runner yet; add `node --test` tests for the pure logic (scene sanitizing, look/widget
  merge, identical-item matching, season-by-date, gallery entry parsing incl. old-format entries) without adding a
  test framework dependency.
- Gallery content: 30+ entries across the five vibes, previews, a handful of video-loop links with credits.
  Gallery changes go to `chrisdfennell/lumina-gallery` as a PR.
