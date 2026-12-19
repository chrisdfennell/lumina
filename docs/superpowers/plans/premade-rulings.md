# Premade scenes: build rulings

Decisions made while building the plan in `2026-12-19-lumina-premade.md`, where the plan and spec didn't settle a question. Each has its reason and what it costs if it was wrong.

| ID | Ruling | Why | Cost if wrong |
|----|--------|-----|---------------|
| R1 | No build step ran the app itself (`npm start`, `npm run dev`). Checks were `node --check`, the node tests, and an offscreen Electron harness with its own temp profile and no single-instance lock that rendered effects and the control window with a stub API. | The installed Lumina was running as the live wallpaper; a dev copy shares its profile and lock and would attach to the desktop. | Behavior that only shows in the real app (apply, undo, downloads, multi-monitor) needs a hand check. |
| R2 | Packaging smoke check is `npx electron-builder --dir --publish never`. | No installer and nothing published. | The NSIS installer step is unchecked. |
| R3 | `check-gallery` requires every YouTube item to carry `credit` with `license: 'CC BY'` and an https URL. | The plan's wording was garbled; the spec says every loop is credited CC BY. | None. |
| R4 | A video loop ships only if `yt-dlp` reports `license` "Creative Commons Attribution license (reuse allowed)" and `playable_in_embed` true. | Verify the license on the video's own page, never guess. | Fewer loops. |
| R5 | Push `premade-scenes` and open a PR to `main`; gallery work goes to a PR on `lumina-gallery`. Neither is merged by the build. | Owner's instruction overrides the plan's "don't push". | None. |
| R6 | Tasks 2 to 4 (pure functions with full test code in the plan) went to one implementer, one commit each, one review. | Small, same-shape work. | One review covered three commits. |
| R7 | A scene with `look: {}` counts as a scene and resets the look to defaults. | An explicit empty look means "plain". | A gallery author's empty look resets the user's look (Undo restores it). |
| R8 | Halloween Embers drops the noir grade. | Noir turned the fire into grey smoke, which looked broken. | None. |
| R9 | Preview stills are rendered without widgets. | A clock or stats widget would freeze a wrong time and 0% in the still. | Stills don't show the clock that applying adds. |
| R10 | Halloween Embers uses the Ink shader in orange with embers and a vignette. | The existing `fire` shader renders upside down (an older bug, left for its own fix). | None. |
| R11 | With a non-empty library, the Scenes panel shows In season and Yours and folds the five vibe rows behind "Show all scenes". An empty library shows every row. | A 1,650 px shelf above Monitors would push existing users' controls far down. | Existing users browse all scenes in one extra click. |
| R12 | `check-gallery` requires a preview on every entry except visualizer and online-source items. | A visualizer still is blank without live audio; an online-source still would re-host someone else's photo. | Two gallery cards without images. |
| R13 | `render-previews --gallery` renders YouTube entries from a short low-res clip fetched with the bundled `yt-dlp` into the script's temp folder, played through the local-video path, and deleted right after. | YouTube refuses the embed from a `file://` page. | Network use and time in a dev-only script. |
| R14 | `gallery:install` and `scene:apply` start the existing `yt-dlp` download when they add (or reuse an undownloaded) YouTube item, and never add a second copy of the same video. | The embed doesn't play from Lumina's wallpaper page; the spec says loops play through the existing download path when clicked. | Download traffic on click, as the spec intends. |
| R15 | Bundled `bin/yt-dlp.exe` updated from 2026.07.04 to the official 2026.12.12 (SHA-256 checked against the release's `SHA2-256SUMS`). | The old one gets HTTP 403 on every YouTube download, which breaks the app's YouTube path and the loops. | A larger diff for one binary. |
| R16 | The R11 fold is decided once per session, from whether the library is empty at the first render. | Folding on a new user's first Apply hid the card they had just clicked. | A new user keeps the full shelf until the next launch. |
| — | Gallery filter chips with no entries are hidden. | An empty chip leads nowhere. | Today's live gallery shows only the search box until it grows. |
