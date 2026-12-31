# Kinetype design

## Intent
An editor dedicated to typography and motion graphics that is easy to use. It must serve three uses equally: music-synced lyric videos, quick preset-based intros, and hand-keyframed work.

## Goals
- One click gives a good-looking result (templates, presets).
- The same project can be refined by hand (keyframes, custom Bezier curves).
- Music sync: waveform, beat detection, snapping, LRC/SRT import, tap-to-time lyrics.
- Camera (2.5D): keyframed position, zoom, rotation and depth, plus one-click flights from word to word.
- Every easing, preset and camera move works in one click and exposes all its values.
- Text on curves (arc, circle, wave, free) that works with every preset.
- Web edition on GitHub Pages: no install, no server, export up to 1080p.
- Desktop edition on GitHub Releases: the same editor plus the features below.

## Non-goals
Footage editing, 3D scenes, accounts, cloud storage, collaboration.

## Desktop-only features
4K export, H.264/ProRes 4444/WebM alpha/PNG sequence through FFmpeg, motion blur, installed system fonts, CSV batch rendering.

## Approaches
1. **One TypeScript/React editor shared by the web and Electron (chosen).** One engine, identical output in both editions. Cost: larger desktop download.
2. Tauri shell. Smaller download, but uses a different browser engine per OS, so text rendering and codecs would differ.
3. Separate native desktop app. Best performance, but everything is built twice.

## Look
Same visual language as Starblast Ship Studio: near-black panels, square corners, hairline borders, IBM Plex Sans, a text menu bar, tabbed panes, dense property fields, a status bar.

## Architecture
- `src/engine`: pure logic. `renderFrame(ctx, project, time)` draws any frame; preview and export both call it.
- `src/engine/script.ts`: the motion code language. A small interpreter without loops, property access or `eval`, so opening a project never runs foreign JavaScript.
- `src/engine/effects.ts`, `look.ts`, `shapes.ts`, `text.ts`: effects as plain settings of a layer, background patterns and finish, outlines and their cuts, counting numbers. A layer with a mask or blend mode is put together on a spare canvas first, so its parts mix as one.
- AI connection (desktop): `electron/mcp/` has the tools with their schemas, the protocol, the HTTP server and the stdio bridge, all without Electron. `electron/mcp.cjs` starts them and passes calls to the page. `src/ai.ts` carries the tools out; `src/engine/ai.ts` turns a request into a changed project (pure, tested). The protocol is written by hand, because a server with tools needs little of it and the official package brings a web framework. Arguments are checked against the schemas before the page sees them. The bridge is copied next to the settings, because an AppImage has no fixed place. For Claude Desktop, `electron/mcp/bundle.cjs` packs the same bridge into `kinetype.mcpb`; it finds the settings of Kinetype by itself and asks the open program for its tools, so an old file stays usable.
- Listening (desktop): AI programs cannot be relied on to take sound, so Kinetype hears for them. `electron/listen/worker.cjs` runs as plain Node.js in a process of its own (the native part of sherpa-onnx crashes in a utility process, and a process gives its memory back). It separates the voice, cuts it at silence (`audio.cjs`), and reads syllables with their times; a second, larger model can read the words again. `src/engine/listen.ts` matches the lines of the AI with the syllables, so words may be misheard without losing the time. Models are pinned by size and SHA-256 in `models.cjs`.
- `src/engine/retime.ts` moves texts that are already there into time (`sync_lyrics`). Without ids it tries the likely orders of the layers, keeps the one that fits the song best, and leaves alone what is not heard.
- Library (desktop): `electron/folder.cjs` works on the files (tested, without Electron), `electron/library.cjs` holds the place, the pictures and what the page may write, `src/files.ts` ties the open project to its file, `src/ui/LibraryDialog.tsx` shows it. A browser has no such folder, so the web edition keeps saving by download.
- `download.html` with `src/download.ts` is the install page; `src/releases.ts` picks the newest file of each system from the GitHub releases.
- `src/ui/ContextMenu.tsx` draws the right-click menu and turns a long press into one; `src/ui/menus.ts` holds the entries for each kind of target.
- `src/find.ts`: every setting with its place, a one-line explanation and other words for it. Tips and the search (`src/ui/FindDialog.tsx`) read the same list; a test fails when a field has no entry. `reveal(setting)` in `src/actions.ts` leads to the field.
- `src/engine/paths.ts`: names of all values that can have keyframes beside the transform, such as `shadow.blur` or `bits.3.x`. Colors are keyed as numbers. `still(layer, t)` gives a layer with these values filled in, so the drawing code knows nothing about them.
- `src/engine/bits.ts`: values of single letters, kept by letter number and renumbered when the text changes. `src/engine/pen.ts`: drawings as points with handles, in shares of the box of the shape; freehand lines are fitted to few points. `src/ui/StageTools.tsx`: both edited in the preview.
- `src/engine/tempo.ts`: the beat as a list of parts, each from a time on with BPM, time signature, steps, swing and rhythm. Everything that follows music reads `beatsOf(project)`, which joins beats and markers.
- The workspace (code, styles, curves, fonts) lives in the browser, apart from projects. Fonts a project uses are copied into its file.
- `src/export`: WebCodecs (web), FFmpeg over IPC (desktop), GIF, PNG.
- `src/ui`: React editor.
- `electron`: desktop shell. The page can only write to paths the user picked in a system dialog.
- A project is one JSON file (`.kinetype`) with its images, audio and fonts embedded.

## Delivery
Push to `main` deploys the web edition. A push that raises the version in `package.json` also builds Windows, macOS and Linux installers and publishes them as a release. Installed programs on Windows and Linux update from it.
