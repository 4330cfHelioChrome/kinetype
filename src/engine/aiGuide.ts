import { FAMILIES, type EaseFamily } from './easing'
import { EFFECTS } from './effects'
import { IN_OUT, LOOPS } from './presets'
import { TEMPLATES } from './project'
import { EXAMPLES, FUNC_HELP, INPUTS, OUTPUTS } from './script'
import { CAM_PROPS } from './types'

/** The reference that an AI can read. It is made from the same lists as the program, so it cannot fall behind. */
const table = (rows: (string | number | null)[][]) => rows.map((r) => `- ${r.filter((x) => x !== null && x !== '').join(' | ')}`).join('\n')

export const AI_GUIDE: Record<string, (fonts: { own: string[]; builtin: string[]; system: string[] }) => string> = {
  basics: () => `# How Kinetype works
- A project is a canvas (default 1920 x 1080) with layers: text, shapes, images, videos. The last layer is in front.
- x and y are pixels from the CENTER of the canvas to the center of the layer. x grows to the right, y downwards. A canvas of 1920 x 1080 shows x -960..960 and y -540..540. With align "left" or "right", x is the left or right edge of the text.
- "size" is the font size in pixels. A capital letter is about 0.7 x size high; get_project and set_layers tell the measured w and h of a layer. Keep about 5% of the canvas free at the edges.
- Times are seconds. A layer is visible from start to end. Its entrance ("in") begins at start, its exit ("out") finishes at end. Keyframes of a layer count from its start.
- The layer rests at its settings; presets move it from and to there, letter by letter ("unit", "stagger").
- Words in *asterisks* get the color "accent" if that is set.

# Making something good
1. new_project (only if the user wants a new one), or get_project for the open one.
2. Decide on few fonts (one or two), few colors (background, text, one accent) and strong differences in size.
3. set_layers with all layers at once. Give each a clear name.
4. show_frames at moments when things rest AND when they move. Correct overlaps, text beyond the canvas and weak contrast.
5. Vary the timing: let elements start 0.1 to 0.4 s after each other, let text rest long enough to be read (about 0.3 s per word, at least 1 s), and end entrances softly (expoOut, backOut).
6. For music, use get_beats and start layers on beats.
7. For lyrics, call listen_to_music until it is finished, correct the words, then set_lyrics with all lines. If the lyrics are already text layers in the project, use sync_lyrics instead: it keeps their look and moves them into time. For kinetic typography use split "word", or take the times from the result and place the most important words yourself with set_layers. Use the loudness to make loud parts larger, faster and brighter than quiet ones.

# Cutting video
- add_files stores a video. Each clip is a layer of type "video" with "asset", "start" and "end" in the project and "trim", the second of the file where it begins. To split a video, make several layers with the same asset. Give clips of one sequence the same "row" and put them behind the texts ("to": "back").
- "speed" 0.5 is slow motion, 2 double speed; 0 holds the picture at "trim". A clip shows (end - start) x speed seconds of its file.
- Transition: let the next clip start 0.5 s before the one before ends, in front of it, with "in": {"preset":"fade","unit":"layer","duration":0.5,"stagger":0} and matching fadeIn and fadeOut.
- "adjust" corrects colors, "crop" cuts edges off, "volume" can have keyframes, for example to lower the sound while a voice speaks.
- show_frames shows what is in the video. listen_to_music hears the clips when the project has no music, so set_lyrics can make subtitles.

Templates for new_project: ${TEMPLATES.map((t) => `${t.id} (${t.note})`).join(', ')}

Example for set_layers:
{"layers":[
 {"type":"shape","shape":"rect","name":"Bar","w":900,"h":14,"y":130,"fill":"#e8432e","in":"wipe","out":"wipe","start":0.3},
 {"type":"text","name":"Title","text":"MAKE IT *MOVE*","font":"Anton","weight":400,"size":260,"accent":"#e8432e","in":{"preset":"rise","stagger":0.04},"out":"fall"},
 {"type":"text","name":"Subtitle","text":"a short film about type","size":54,"weight":400,"y":210,"start":0.6,"in":"up","out":"fade"}
]}`,
  motions: () => `# Entrances and exits ("in", "out")
name | what | defaults: unit, duration, stagger, ease
${table(IN_OUT.map((p) => [p.id, p.name, p.defaults.unit, p.defaults.duration, p.defaults.stagger, p.defaults.ease]))}
- custom | needs "from": the hidden state with x, y, scale, rotation, opacity, blur, clip
"order" is forward, reverse, center or random. "amount" makes the motion larger or smaller.

# Loops ("loop")
name | what | defaults: unit, speed, stagger
${table(LOOPS.map((p) => [p.id, p.name, p.defaults.unit, p.defaults.speed, p.defaults.stagger]))}
"beat" pulses "speed" times a second: for 120 BPM use 2. "karaoke" fills the letters with "color" over the length of the layer.

"more" stacks further motions on top.`,
  effects: () => `# Effects ("effects": switch on, "effectsOff": switch off)
${table(EFFECTS.map((e) => [e.id, e.name, e.note, e.textOnly ? 'text only' : null]))}
Several can be combined. Their values are in depth, split, copies, mark, shadow, choppy and stroke; set these to fine-tune, or null to remove.
"fx" (0 to 1, keyframes possible) fades depth, split and copies. "mask" shows a layer only inside another one: colored shapes in the letters of a text.`,
  easing: () => `# Easing
Short names: linear, hold, easeIn, easeOut, easeInOut, expoOut, expoInOut, backOut, elasticOut, bounceOut
With values (dir is in, out or inOut):
${table((Object.keys(FAMILIES) as EaseFamily[]).filter((f) => FAMILIES[f].params.length).map((f) => { const q = FAMILIES[f]; return [`${f}(${[...(q.dirs ? ['dir'] : []), ...q.params.map((x) => x.label.toLowerCase())].join(',')})`, ...q.params.map((x) => `${x.label} ${x.min}..${x.max}, normal ${x.def}`)] }))}`,
  keyframes: () => `# Keyframes
{"keyframes":{"x":[{"t":0,"v":-400,"ease":"expoOut"},{"t":0.8,"v":0}]}}
t is in seconds from the start of the layer (project time for the camera and the project). The ease of a keyframe shapes the way to the next one. The list replaces all keyframes of that property.
Layer: x, y, z, scale, sx, sy (stretch), rotation, skew, opacity, blur, tracking (letter spacing), bend, along (shift on a curve), mix (0..1 blend to "tint"), fx (strength of the effects), trimStart, trimEnd, trimShift (part of the outline that is drawn, 0..1)
Also: size, lineHeight, strokeWidth, stroke, tint, accent, w, h, radius, points, dash, gap, fill.color, fill.color2, fill.angle, shadow.color, shadow.blur, shadow.x, shadow.y, depth.size, depth.angle, depth.color, split.size, split.angle, copies.count, copies.x, copies.y, copies.rotation, copies.radius, copies.scale, copies.fade, copies.delay, mark.color, mark.size, mark.pad, mark.radius, path.radius, path.lift, path.height, path.length, and bits.<n>.x/y/rotation/scale/opacity/color for single letters
Project: background.color, background.color2, background.angle, background.pattern.color/opacity/size/angle, look.grain, look.vignette, look.scanlines
Colors are written "#rrggbb". A group such as shadow has to be switched on before it can have keyframes; both may be in the same call.
A line that draws itself: a shape with stroke and strokeWidth, and keyframes trimEnd 0 to 1.`,
  code: () => `# Motion code ("code": {"source": ..., "unit": "char"})
A small language that calculates how each letter (word, line) is moved. One assignment per line, # starts a comment, "param name = default, min, max" makes a slider for the user. if (…) { } else { } and and/or/not exist. There are no loops and no other access.

Read:
${table(INPUTS)}
Set:
${table(OUTPUTS.map(([k, d, v]) => [k, d, v === null ? '' : `normal ${v}`]))}
Functions:
${table(FUNC_HELP)}

Example "${EXAMPLES[0].name}":
${EXAMPLES[0].source}

Example "${EXAMPLES[1].name}":
${EXAMPLES[1].source}`,
  camera: () => `# Camera
Rest: x 0, y 0, zoom 1. x and y are the point of the scene in the middle of the frame. zoom 2 shows half of the canvas. Properties: ${CAM_PROPS.join(', ')}. Layers farther away (z > 0) move less.
"move": push (slow zoom in), pull, drift, orbit, beats (a punch on every beat), hit (shake at "time").
"flight": the camera visits layers one after the other. Make one text layer per word or phrase, all lasting to the end, then {"flight":{"layers":[ids],"layout":"tumble","travel":0.6,"fill":0.7,"overview":true}}. The layout places the layers; "keep" uses their own positions, which then should lie apart from each other, also outside of the canvas.
"pinned" layers stay on the screen. {"reset":true} brings the camera back.`,
  fonts: ({ own, builtin, system }) => `# Fonts
Always there: ${builtin.join(', ')}
Weights: Inter 400 700 800, Space Grotesk 400 700, Playfair Display 400 800, JetBrains Mono 400 700, Noto Sans KR 400 700 900, Nanum Myeongjo 400 800. All others: 400.
Korean text: Noto Sans KR, Black Han Sans, Do Hyeon, Jua, Nanum Myeongjo, Nanum Pen Script.
${own.length ? `Added by the user: ${own.join(', ')}` : 'The user has added no fonts. add_files takes .ttf, .otf, .woff and .woff2.'}
${system.length ? `Installed on this computer: ${system.slice(0, 400).join(', ')}` : ''}`,
}
