# Kinetype

An editor made only for typography and motion graphics. Pick a preset, change the text, export a video.

- **Web edition:** https://4330cfheliochrome.github.io/kinetype/
- **Desktop edition:** [Releases](https://github.com/4330cfHelioChrome/kinetype/releases/latest)

## What it does

| | Web | Desktop |
|---|---|---|
| 24 in/out presets, 13 loops, 7 templates | ✓ | ✓ |
| Keyframes with easing and custom Bezier curves | ✓ | ✓ |
| Music, waveform, beat detection, snapping | ✓ | ✓ |
| Lyrics: LRC/SRT import, tap to time, karaoke fill | ✓ | ✓ |
| Text, shapes, images, your own font files | ✓ | ✓ |
| MP4, WebM, GIF, PNG up to 1080p | ✓ | ✓ |
| 1440p and 4K export | | ✓ |
| ProRes 4444 and PNG sequence with transparency | | ✓ |
| Motion blur | | ✓ |
| Fonts installed on the computer | | ✓ |
| Batch export from a CSV file | | ✓ |

Projects stay on your computer. Nothing is uploaded. A saved `.kinetype` file contains its images, music and fonts.

## Three ways to work

1. **Presets:** choose a template or click a preset, then edit the text under Properties.
2. **Keyframes:** press ◆ next to a property, move the playhead, change the value. Click a keyframe to edit its curve.
3. **Music:** Audio > Add music > Detect beats. Audio > Lyrics adds timed lines. To restyle a whole song, click the name of the lyrics row and edit once.

**Batch export (desktop):** write `{{name}}` in a text layer, then load a CSV file with a `name` column in the Export window. Each row becomes one video.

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
| `electron` | Desktop shell and FFmpeg |

## Publishing

- **Web:** every push to `main` deploys. Settings > Pages > Source must be "GitHub Actions".
- **Desktop:** raise `version` in `package.json`, then open Actions > Release desktop edition > Run workflow. Pushing a tag with the same number, for example `v0.2.0`, does the same.

## License

MIT, see [LICENSE](LICENSE).

## Third-party software

The desktop edition includes [FFmpeg](https://ffmpeg.org) (GPL-3.0) as a separate program. Bundled fonts use the SIL Open Font License. Mediabunny is MPL-2.0.

## Changes

### 0.1.0
- First version: web and desktop editions.
