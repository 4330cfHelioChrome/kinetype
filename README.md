# Kinetype

An editor for typography and motion graphics that also cuts video. Pick a preset, change the text, export a video.

- **Web edition:** https://4330cfheliochrome.github.io/kinetype/
- **Desktop edition:** [Install page](https://4330cfheliochrome.github.io/kinetype/download.html) (all files: [Releases](https://github.com/4330cfHelioChrome/kinetype/releases/latest))
- **Guide:** https://4330cfheliochrome.github.io/kinetype/guide.html

## Finding your way

- **Ctrl+F** searches everything: commands, settings, presets, effects, templates, layers and the guide. Other words and Korean work too, for example `kerning`, `glow` or `자간`. Choosing a setting opens it and marks the field.
- Point at any setting or button for a short explanation.
- The settings of a layer are grouped: Content, Place, Motion, Look.
- **First steps** on the left lead from nothing to a video. Help > First steps brings them back.

## What it does

| | Web | Desktop |
|---|---|---|
| 32 in/out presets plus a custom one, 20 loops, 15 templates | ✓ | ✓ |
| Effects: 3D depth, long shadow, color split, echo, copies, radial, markers, neon, sticker, stop motion | ✓ | ✓ |
| Single letters by hand: place, turn, size, opacity, color and font of each letter | ✓ | ✓ |
| Pen and freehand drawing, points of every shape editable, text along a drawing | ✓ | ✓ |
| Any number of In, Loop and Out motions on top of each other | ✓ | ✓ |
| Gradients with many colors: straight, from the center, around the center | ✓ | ✓ |
| Counting numbers, clocks and percentages | ✓ | ✓ |
| Masks: pictures and shapes inside letters, or cut out | ✓ | ✓ |
| Moving background patterns, film grain, dark corners, scan lines | ✓ | ✓ |
| Outlines that draw themselves, dashes, 10 shapes | ✓ | ✓ |
| Text on an arc, circle, wave or free curve, with every preset and keyframes | ✓ | ✓ |
| Camera: pan, zoom, rotation, depth, shake, depth blur, automatic flights from word to word | ✓ | ✓ |
| Keyframes for sizes, colors, gradients, outlines, shadows, effects, single letters and the background | ✓ | ✓ |
| Keyframes with adjustable easing (overshoot, bounces, swings, damping, steps, Bezier), edited one by one or many together | ✓ | ✓ |
| Squash and stretch: side handles, keyframes, ready motions with sliders | ✓ | ✓ |
| Motion code: write how letters move and stretch, with live errors and your own sliders | ✓ | ✓ |
| Workspace: your code, styles, curves and fonts, kept for every project | ✓ | ✓ |
| Right-click menus for each thing: layers, canvas, keyframes, ruler, camera, music, values, presets | ✓ | ✓ |
| Beat: BPM, time signatures, changes in the middle, triplets, swing, rhythms, tap, metronome | ✓ | ✓ |
| Music, waveform, beat detection, snapping | ✓ | ✓ |
| Lyrics: LRC/SRT import, tap to time, karaoke fill | ✓ | ✓ |
| Video: split, trim, speed, backwards, freeze, transitions, color looks, crop, volume, fades, separate sound clips | ✓ | ✓ |
| Text, shapes, images, uploaded font files (TTF, OTF, WOFF, WOFF2) | ✓ | ✓ |
| Layouts for phones, tablets and large screens | ✓ | |
| MP4, WebM, GIF, PNG up to 1080p | ✓ | ✓ |
| Converts videos that cannot be played directly (AVI, MKV, HEVC and others) | | ✓ |
| 1440p and 4K export | | ✓ |
| ProRes 4444 and PNG sequence with transparency | | ✓ |
| Motion blur | | ✓ |
| Library: projects as cards with pictures, folders with colors and icons, search, export of a whole folder | | ✓ |
| Saves to the same file, asks before unsaved changes are lost | | ✓ |
| Fonts installed on the computer | | ✓ |
| Batch export from a CSV file | | ✓ |
| MCP: an AI such as Claude works in the open project | | ✓ |
| Lyrics read from the music by an AI and placed in time | | ✓ |

Projects stay on your computer. Nothing is uploaded. A saved `.kinetype` file contains its images, music and fonts.

## Ways to work

1. **Presets:** choose a template or click a preset, then edit the text under Properties.
2. **Keyframes:** press ◆ next to a property, move the playhead, change the value. Click a keyframe to edit its curve.
3. **Music:** Audio > Add music > Detect beats. Audio > Lyrics adds timed lines. To restyle a whole song, click the name of the lyrics row and edit once.

4. **Camera:** press C, drag the preview to pan, turn the wheel to zoom, press K to keyframe. Or write a sentence, choose Edit > Split into words, then Fly through layers.

5. **Curved text:** select a text, open Curve in the properties and choose what it follows. Drag the yellow handles of a free curve in the preview.

6. **Motion code:** select a text and open the Code tab, or start from Presets > Code. `y = -100 * abs(wave(t - i * 0.05))` makes the letters jump one after another. **Add to workspace** keeps the code for every project. The [guide](https://4330cfheliochrome.github.io/kinetype/guide.html#code) explains the language.

7. **Effects:** open Presets > Effects and click tiles to switch them on and off. Their values are under Properties. Keyframe Effect strength to let them grow.

8. **Numbers and masks:** Add > Counting number replaces `{n}` in a text by a running number. Shadow, blend and mask > Show only inside puts a layer into the letters of another one.

9. **Beat:** press B, enter BPM and time signature, and everything snaps to it. Shift+B changes the beat at the playhead. Snap to, Swing and Rhythm choose the steps.
10. **Single letters:** select a text and press E. Drag, turn and size letters in the preview, or type values under Single letters. **Uneven** shakes them up a little.
11. **Drawing:** press P for the pen or D for freehand. E shows the points of any shape. Under Curve, a text can follow a drawing.
12. **Menus:** right-click anything, or hold a finger on it, to see what can be done with it.
13. **Video:** drop a video onto the window. S splits it at the playhead, `[` and `]` cut off its start and end, Shift+Delete removes a part and closes the gap. Speed, sound and colors are under Properties.

**Fonts:** open the font list and click Upload, or drop font files onto the window.

**Moving the workspace:** File > Save workspace writes your code, styles, curves and fonts into one file. File > Open workspace adds them in another browser or the desktop edition.

**Batch export (desktop):** write `{{name}}` in a text layer, then load a CSV file with a `name` column in the Export window. Each row becomes one video.

**Library (desktop):** press Ctrl+L. Projects are kept in the folder `Kinetype` in your Documents folder; More > Change the library folder picks another one. Right-click a card or a folder for everything it can do.

## Working with an AI (MCP)

The desktop edition can be used by AI programs over the [Model Context Protocol](https://modelcontextprotocol.io). The AI edits the open project, looks at frames to check its work, and exports. Every step appears at once and can be undone with Ctrl+Z. It is off until you switch it on.

1. In Kinetype choose **File > Connect an AI** and switch it on.
2. Connect your program:
   - **Claude Desktop:** click **Save extension**, or download [kinetype.mcpb](https://github.com/4330cfHelioChrome/kinetype/releases/latest/download/kinetype.mcpb). In Claude Desktop open Settings > Desktop app > Extensions > Manage > Advanced settings (older versions: Settings > Extensions > Advanced settings), click **Install Extension…** and choose the file. Node.js is not needed. Later updates of Kinetype update the extension too (extensions from before 0.17.1 have to be installed again once).
   - **Claude Code:** copy the command that the window shows and run it in a terminal.
   - **Other programs:** the window shows the address and the key.
3. Keep Kinetype open and ask, for example: "Make a 5 second title in Kinetype that says HELLO, with the letters bouncing in."

| Tools | What they do |
|---|---|
| `get_reference`, `get_project`, `get_beats` | Read the manual, the project and the beat |
| `show_frames`, `show_graph`, `check_project` | Look at pictures of the video and at curves of motions; find texts that are cut off, overlap, are hard to see or too short to read, and empty times |
| `listen_to_music`, `set_lyrics`, `sync_lyrics` | Find what is sung and when; add lyrics in time; move lyrics that are already there into time |
| `new_project`, `set_project`, `set_layers`, `delete_layers`, `set_camera`, `add_files`, `undo`, `play` | Change the open project |
| `arrange_layers` | Rows, columns, grids and starts one after the other, from the measured sizes; copies of scenes |
| `edit_clips` | Cut videos and sound: split, take parts out, change the speed, freeze, join, let clips go over into each other |
| `add_transition` | Cover the canvas with moving shapes while the scene changes |
| `list_projects`, `open_project`, `save_project` | Use the library |
| `export_video`, `export_status` | Export into `Videos/Kinetype`, without overwriting anything |

**Lyrics from music:** ask "Listen to the music and add the lyrics in time". Kinetype separates the voice from the instruments, reads the words, and places the lines that the AI writes where they are sung. It asks before it fetches what it needs from github.com, once: 193 MB for Korean, English, Japanese and Chinese, or 757 MB for better words and other languages. The music itself is sent nowhere; the AI gets only the text and the times. Reading takes about a third of the length of the song, longer with the large files. If words are misheard, give the AI the right lyrics: it needs no times.

If the lyrics are already written as text layers, ask "Move the lyrics into time with the music": only their times change. Other texts, such as titles, stay as they are.

Safety: the server listens on this computer only (`127.0.0.1`), asks for a key and refuses web pages. Locked layers stay as they are. Before unsaved work would be replaced, Kinetype asks you. The AI can read only images, music and fonts from the disk.

## Development

Needs [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
```

| Command | Result |
|---|---|
| `npm run dev` | Web edition with live reload |
| `npm test` | Tests |
| `npm run build` | Web edition in `dist/` |
| `npm run desktop` | Desktop edition from source |
| `npm run dist` | Installer for this system in `release/` |

| Folder | Content |
|---|---|
| `src/engine` | Animation logic and drawing. No interface code. |
| `src/export` | Video, GIF and image export |
| `src/ui` | Interface |
| `electron` | Desktop shell, FFmpeg and the connection for AI programs |
| `public/guide.html` | The guide. Its pictures are in `public/guide-img`. |

## Publishing

- **Web:** every push to `main` deploys. Settings > Pages > Source must be "GitHub Actions".
- **Desktop:** also automatic. Add `### <version>` with the changes at the top of Changes below, raise the version with `npm version <version> --no-git-tag-version`, and push to `main`. The workflow sees that the version has no release, builds Windows and Linux, then publishes. The macOS file comes from a second workflow, `release-mac.yml`, and is added when GitHub has a free macOS machine; if it is missing, the next push asks again. Pushes with an unchanged version publish nothing.
- **If a Windows or Linux build fails**, the release stays a hidden draft. Push the fix, or use Actions > Release desktop edition > Run workflow.

## License

MIT, see [LICENSE](LICENSE).

## Third-party software

The desktop edition includes [FFmpeg](https://ffmpeg.org) (GPL-3.0) as a separate program, and [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0). To read lyrics it fetches, after a question, the models SenseVoice (FunASR model license), Whisper (MIT) and MDX-Net 9482 of [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui) (MIT). Bundled fonts use the SIL Open Font License. Mediabunny is MPL-2.0.

## Changes

### 0.18.0

- An AI can arrange layers by their real sizes (`arrange_layers`): rows, columns and grids, cards of several layers as one piece, one after the other or on beats, fitted into the canvas, and copies of whole scenes.
- It gives settings that several layers share only once, and changes many layers with one entry.
- `check_project` also says what could look better: things that are almost in line or almost the same size, arrive all at once, move stiffly, vanish abruptly or stand still for long.
- The manual for the AI has a part on design: nine color palettes with measured contrast, font pairs, sizes, and timing for each mood.
- The list of the tools is a third shorter, so more of the AI's memory is left for your work.

### 0.17.2

- The list of tools is also renewed while Claude Desktop runs when the settings folder is a link.

### 0.17.1

- The extension for Claude Desktop updates itself with the program. It uses the tools of the Kinetype that is installed, also when that one is newer. **Install the extension from this version once; after that it is never needed again.** Extensions from before 0.17.1 show new tools but refuse to run them.

### 0.17.0

- Scene transitions: color wipe, stripes, growing circle and flash cover the canvas at the playhead while the scene changes behind them. They are in the menu Add and in the right-click menu of the canvas.
- An AI can cut videos in steps (`edit_clips`), add scene transitions (`add_transition`), move a layer along a drawn line (`follow`), fit a text to the width (`fitWidth`), look at the curves of a motion (`show_graph`) and have the project measured for mistakes (`check_project`).
- `show_frames` takes a time range and up to 24 pictures, and makes them as large as the AI can see.
- A camera flight that an AI adds begins with its first layer, visits the layers in the given order and leaves the camera of other scenes alone. In the program, too, a flight now starts when its first layer appears.
- The manual for the AI has recipes for scenes, weight, own easing curves, charts, paths and captions.
- Sizes that are reported to the AI are those at rest, not those of the first frame.

### 0.16.0

- Video. Add clips, split and trim them, change their speed, play them backwards, freeze a picture, and let one go over into the next. Every motion, effect, mask and keyframe that Kinetype has works on them.
- Sound of clips: volume with keyframes, mute, fades, pitch kept at other speeds, detaching from the picture, and any number of extra sound clips.
- Color looks, brightness, contrast, saturation, hue, sepia, crop and round corners for videos and images.
- New keys: `[` and `]` cut off the start and the end, Shift+Delete closes the gap. S also splits the video under the playhead when nothing is selected.
- Project files contain their videos. Older projects open as before; projects with videos need this version.
- The desktop program converts videos that it cannot play. An AI can add and cut videos.

### 0.15.0

- Lyrics that are already in the project can be moved into time with the music by an AI. Their look, place and motion stay. A text with several lines can be split into lines or words on the way.

### 0.14.0

- An AI can listen to the music of the project (desktop). It finds what is sung and when, corrects the words, and adds the lyrics in time, as lines or word by word. Everything runs on your computer; the files for it are fetched once, after a question.
- The green Install button also shows on phones and narrow windows, as an icon. The line at the bottom links to the program.
- The install page has a new icon for the AI connection.

### 0.13.0

- Claude Desktop is connected with one file, `kinetype.mcpb`, instead of editing its settings. File > Connect an AI saves it, and it is also with every release.

### 0.12.0

- Connect an AI (desktop): Claude and other programs can work in the open project over MCP. They add and animate layers, move the camera, follow the beat, look at the result and export it. You see every step, and Ctrl+Z takes it back. Switch it on under File > Connect an AI.

### 0.11.0

- Find anything (Ctrl+F): one search for commands, settings, presets, effects, templates, layers and the guide. It knows other words and Korean ones, and leads to the field itself.
- Every setting has a short explanation. Tips appear faster and are easier to read.
- The settings of a layer can be shown by group: Content, Place, Motion, Look.
- First steps: five steps from a template to a finished video, ticked off as you go.
- A search field for presets, and buttons to start with in an empty project.

### 0.10.2

- Fixed: beat lines and the playhead showed through the names column of the timeline, and notes slid under it when scrolling.

### 0.10.1

- The mouse wheel zooms the timeline in and out around the pointer. Shift+wheel scrolls sideways; Alt+wheel, or the wheel over the names, scrolls up and down.

### 0.10.0

- Single letters: press E on a text to move, turn, size, color and fade each letter by hand, or give it its own font. All of it can have keyframes.
- Keyframes for nearly every number and color: size, outline, gradient, shadow, depth, copies, markers, shape size, background, pattern, grain and more.
- Motions on top of each other: any number of In, Loop and Out motions per layer, each with its own start. Shift+click a preset to add one.
- Pen (P) and freehand (D). The points of every shape can be edited (E), and text can follow a drawing.
- **Lift** sets the distance between a curve and its text.
- Gradients with up to 17 colors, straight, from the center or around the center, for layers and the background.
- All 17 blend modes.
- Fixed: after choosing a color, the next click on a field below could miss.

### 0.9.0
- Library in the desktop program: a folder on your computer whose projects are shown with picture, name and date. Open, rename, copy, move by dragging, delete to the recycle bin, search and sort.
- Folders inside the library, each with its own color, icon or picture.
- Export every project of a folder at once.
- The desktop program saves to the same file (Ctrl+S), has Save as (Ctrl+Shift+S), marks unsaved changes and asks before another project replaces them.

### 0.8.0
- Install page: finds the right file for your computer, shows what the program adds and how to install it on Windows, macOS and Linux. If the newest version has no macOS file yet, it offers the last one that has.
- The install button, the Export window, the Help menu and the guide lead to it.

### 0.7.1
- The GitHub mark at the bottom right opens the repository.
- Everything in the Add menu, the Shape menu and the right-click menu of the canvas has its own icon.

### 0.7.0
- Right-click menus that depend on what was clicked: layers, empty canvas, layer names, timeline rows, keyframes, ruler, markers, beat flags, camera, music, values, presets and workspace items.
- On touch screens, hold a finger on something to open its menu.
- New commands in the menus: add text or a shape at the clicked place, select layers that lie under others, flip, to the front or back, start or end at the playhead, reset a value.
- The desktop program has a copy and paste menu in text fields.

### 0.6.0
- Beat: enter BPM and time signature, and layers, keyframes, new text and the playhead snap to it. Bars and beats are drawn in the timeline.
- The beat can change at any place: each part has its own tempo, time signature, steps and rhythm. Later parts keep their bar when an earlier tempo changes.
- Bars, beats and 2 to 8 steps per beat including triplets, swing, ready rhythms (backbeat, offbeat, gallop, tresillo), your own pattern, or any number of hits spread evenly.
- Tempo by tapping or from the music, and a metronome.
- Move the selection to the beat (Q), one layer per beat, letters in the rhythm, loops once per step, beat or bar. Motion code and camera moves follow the beat.

### 0.5.0
- 15 effects that can be combined: 3D block, long shadow, color split, glitch split, echo trail, outline stack, radial copies, highlighter, label, underline, strike through, circled, neon, soft shadow, sticker. Also stop motion. Effect strength can be keyframed.
- Counting numbers: `{n}` in a text runs from one number to another, with decimals, thousands or as a clock.
- Masks: show a layer only inside or outside another one.
- Moving background patterns (dots, grid, stripes, checkerboard, rays, soft lights) and a finish of film grain, dark corners and scan lines.
- Outlines can be drawn, cut and shifted with keyframes, and dashed with running dashes. New shapes: arrow, speech bubble, heart, plus.
- Color blend: keyframe a layer from its color to another.
- Several keyframes at once: select them with a frame or Ctrl+click, then move, stretch, reverse, ease, copy or delete them together.
- 8 new in/out presets, 7 new loops and 6 new templates. Letters can be shown in capitals or small.
- Thick outlines no longer cover the neighbouring letters.

### 0.4.0
- Motion code: a small, safe language for moving, squashing, stretching, turning and coloring letters, words, lines, shapes and images. Live errors with line numbers, `param` lines become sliders, 8 examples to start from.
- Workspace: keeps your code, styles, curves and fonts for every project, and saves them to a file for other computers.
- Stretch X and Stretch Y with keyframes, and side handles in the preview.
- Fonts: upload button for several files at once. The font list shows every name in its own font, with search and arrow keys.
- Icons for play, undo, align and the other tools.
- Layouts for phones (upright and on the side), tablets and large screens. Larger touch targets, Multi button to select several layers.
- Guide with pictures, a code reference and all shortcuts.
- Desktop: looks for new versions at the start and installs them on closing (Windows and Linux). Help > Check for updates does it at once; on macOS it opens the download page.
- New versions are released automatically.

### 0.3.0
- Text on a curve: arc, circle, wave, or a free curve with four handles in the preview. All presets, accents and splitting work on it.
- Bend and Along the curve can be keyframed. Buttons add a full turn or a run along the curve, and Close the circle fits the radius to the text.
- Template: Round badge.

### 0.2.0
- Camera with keyframes: position, zoom, rotation, forward movement, shake and depth blur. Layers have a depth and can ignore the camera.
- Fly through layers: builds a camera flight in one click, with six arrangements. Quick moves: push in, pull out, drift, tilt, punch on beats, shake.
- Whole scene view that shows and moves the camera's frame.
- Easing settings: strength, overshoot, swings, damping, number and height of bounces, steps, exact Bezier values, in / out / in-out. Curves can be saved.
- Custom in/out motion with every start value, and a strength setting for all presets.
- Split text into words, lines or letters. Accent words with a second color. Fit text to the canvas. Align buttons. Slant.
- Copy and paste styles and keyframes. Save styles for other projects.
- Motion paths, preview zoom, repeat range, slow playback, project color swatches, keyframe navigation, pixel nudging.

### 0.1.0
- First version: web and desktop editions.
