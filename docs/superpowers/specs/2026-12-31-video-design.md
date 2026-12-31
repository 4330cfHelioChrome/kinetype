# Video editing

**Why:** Kinetype already has layers, a timeline, sound, effects and export. With clips it also serves as a simple video editor.

**Goals:** cut, trim, change speed, control sound and color, join clips. Everything that exists for layers works on clips. **Not goals:** multicam, color wheels, LUT files, proxies.

## Decisions

- A clip is a layer of type `video` with `trim`, `speed`, `reverse` and `volume`. A sound clip is the same layer with `soundOnly`. So keyframes, motions, masks, undo and the AI tools need no second system.
- Bytes stay out of the project: an asset holds a key. The browser keeps the files in IndexedDB, the desktop program in `userData/videos`. A saved project is its JSON text, the videos, and 24 bytes that say where the text ends.
- The preview plays one media element per clip and corrects its time. Export decodes exact pictures, so it does not depend on the preview.
- Another speed keeps the pitch by overlapping short pieces of the sound (`stretch.ts`).
- Changing speed, freezing and Shift+Delete move what follows in the same row only, so titles on other rows stay.
- Formats that the player does not know are converted once with the bundled FFmpeg (desktop). The website explains what to use instead.

## Limits

Two clips of a transition need their own decoders, and 4K clips can make the preview slow. The export stays exact.
