import { FAMILIES, type EaseFamily } from './easing'
import { EFFECTS } from './effects'
import { IN_OUT, LOOPS } from './presets'
import { TEMPLATES } from './project'
import { EXAMPLES, FUNC_HELP, INPUTS, OUTPUTS } from './script'
import { CAM_PROPS } from './types'

/** Colors that fit together. Tests measure their contrast: text at least 7, accents at least 3 against the background. */
export const PALETTES: { name: string; mood: string; background: string; text: string; accents: string[] }[] = [
  { name: 'Night lime', mood: 'technology, launches, sport', background: '#0e1013', text: '#f4f6f0', accents: ['#c8f135', '#6c7bff'] },
  { name: 'Paper red', mood: 'bold titles, culture, food', background: '#fff4e4', text: '#1b1712', accents: ['#d93a1e', '#1f5c57'] },
  { name: 'Deep teal', mood: 'calm, explaining, nature', background: '#0b2f33', text: '#f3f1e7', accents: ['#ffb54a', '#5fd3bc'] },
  { name: 'Cobalt pop', mood: 'advertising, young, loud', background: '#1b34d6', text: '#ffffff', accents: ['#ffe14d', '#ff9ec4'] },
  { name: 'Sun block', mood: 'happy, children, events', background: '#ffd23f', text: '#1c1a2e', accents: ['#c21f4a', '#1d4ed8'] },
  { name: 'Ink and blush', mood: 'fashion, beauty, weddings', background: '#f7e6e1', text: '#2a1420', accents: ['#a3274a', '#35524a'] },
  { name: 'Cinema', mood: 'trailers, drama, lyrics', background: '#0a0a0c', text: '#f2ece0', accents: ['#e6533c', '#b99b63'] },
  { name: 'Lilac night', mood: 'music, dreams, evenings', background: '#1d1235', text: '#f6efff', accents: ['#ff7ac6', '#8ce9ff'] },
  { name: 'Clean grey', mood: 'business, numbers, news', background: '#f2f4f7', text: '#141b2a', accents: ['#1f5eff', '#c2410c'] },
]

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
   Read get_reference "design" for palettes, font pairs and timing, unless the user gave you a style.
3. set_layers with all layers of a scene at once. Give each a clear name. What they share goes into "defaults" once: {"defaults":{"font":"Inter","fill":"#ffffff","start":2,"end":5,"in":"up"},"layers":[{"text":"One"},{"text":"Two"}]}. Then arrange_layers puts them in a row, column or grid by their real sizes and lets them begin one after the other. For cards or a numbered list make every entry complete at the same place (dot, number, text beside it), then arrange with "ids": [[dot1, number1, text1], [dot2, number2, text2]], "align": "start". The same change for many layers: {"ids":[...],"fill":"#ff0000"}.
4. show_frames at moments when things rest AND when they move; for a motion or transition use from, to and count over that second. Then check_project, which measures overlaps, edges, contrast and reading time and names what could look better. Correct it, and look again.
5. Text of unknown width: "fitWidth": 0.9 instead of guessing "size". Vary the timing: let elements start 0.1 to 0.4 s after each other, let text rest long enough to be read (about 0.3 s per word, at least 1 s), and end entrances softly (expoOut, backOut).
6. For scenes, shapes that move well, charts, paths and own easing graphs read get_reference "recipes". For music, use get_beats and start layers on beats.
7. For lyrics, call listen_to_music until it is finished, correct the words, then set_lyrics with all lines. If the lyrics are already text layers in the project, use sync_lyrics instead: it keeps their look and moves them into time. For kinetic typography use split "word", or take the times from the result and place the most important words yourself with set_layers. Use the loudness to make loud parts larger, faster and brighter than quiet ones.

# Cutting video
- add_files stores a video. Each clip is a layer of type "video" with "asset", "start" and "end" in the project and "trim", the second of the file where it begins. Look at the material first: put it in with set_layers, then show_frames with from, to and count.
- Cut with edit_clips: split, cut (takes a part out), remove, speed, freeze, join and transition. What follows in the row moves along, so nothing has to be calculated. Give clips of one sequence the same "row", or use join. Texts lie in rows of their own and do not move; add them after cutting.
- With set_layers, "speed" 0.5 is slow motion, 2 double speed; 0 holds the picture at "trim". A clip shows (end - start) x speed seconds of its file. Put videos behind the texts with "to": "back".
- "adjust" corrects colors, "crop" cuts edges off, "volume" can have keyframes, for example to lower the sound while a voice speaks.
- show_frames shows what is in the video. listen_to_music hears the clips when the project has no music, so set_lyrics can make subtitles.

Templates for new_project: ${TEMPLATES.map((t) => `${t.id} (${t.note})`).join(', ')}

Example for set_layers:
{"layers":[
 {"type":"shape","shape":"rect","name":"Bar","w":900,"h":14,"y":130,"fill":"#e8432e","in":"wipe","out":"wipe","start":0.3},
 {"type":"text","name":"Title","text":"MAKE IT *MOVE*","font":"Anton","weight":400,"size":260,"accent":"#e8432e","in":{"preset":"rise","stagger":0.04},"out":"fall"},
 {"type":"text","name":"Subtitle","text":"a short film about type","size":54,"weight":400,"y":210,"start":0.6,"in":"up","out":"fade"}
]}`,
  design: () => `# Decide first
Before the first layer, settle four things and keep them for the whole video: one palette, one or two fonts, one kind of movement, and what the eye should see first in every scene. Follow the wishes and brand colors of the user; what follows is only for what they leave open. Do not take the same palette every time.

# Palettes (measured: the text and both accents can be read on the background)
${PALETTES.map((c) => `- ${c.name} (${c.mood}): background ${c.background}, text ${c.text}, accents ${c.accents.join(' and ')}`).join('\n')}
The first accent is for the one thing that matters in a scene, the second for shapes. Text on an accent takes the background color or the text color, whichever differs more in brightness. Scenes may swap background and accent.

# Fonts
- Loud: Anton or Archivo Black for titles (weight 400), with Inter 400 or 700 for the rest.
- Technical: Space Grotesk 700 with JetBrains Mono.
- Elegant: Playfair Display 800 or italic with Inter 400. Friendly: Pacifico only for one or two words.
- Korean loud: Black Han Sans with Noto Sans KR. Friendly: Jua or Do Hyeon. Elegant: Nanum Myeongjo 800 with Nanum Myeongjo 400.
- Letter spacing: large titles -2% of the size ("tracking"), small capitals +8%.

# Sizes on a canvas of 1920 x 1080 (1080 x 1920: titles about the same, the rest 1.3 times)
Title 220 to 420, second line 64 to 96, small notes 40 or more. Neighbors differ by 1.5 times or are equal. One thing per scene is large; do not fill the rest, empty space is part of it.

# Place
Centered is safe but plain. Stronger: a large title at the left edge (align "left", x -864), something small at the opposite corner; or one word cut off by the edge on purpose. Use the same left edge in all scenes. Let arrange_layers do rows, columns and grids.

# Movement by mood
- Energetic: 0.25 to 0.45 s, expoOut or back(out,1.6), stagger 0.02 to 0.04, cuts on beats. Presets slam, pop, rise, stretch.
- Elegant: 0.8 to 1.2 s, power(out,4), stagger 0.05 to 0.08, few things at a time. Presets rise, blur, fade, spread.
- Playful: 0.5 to 0.8 s, elastic(out) or bounce, rotations of 5 to 12 degrees. Presets drop, squash, swing.
- Technical: 0.2 to 0.4 s, steps or expo(inOut), type, scramble, glitch in small doses, grid pattern behind.
A scene of a short video lasts 1.5 to 3 s. The last one rests longer, 2 s or more, so that the name or link can be read.`,
  recipes: () => `# Scenes
Divide the project into scenes and end the layers of a scene where the next one begins. A hard cut on a beat works well. For more, call add_transition at that time, with colors of the design. Do not use the same transition more than two or three times, and keep one direction.

# What makes motion look good
- Entrances end softly (expoOut, power(out,4)), exits begin softly and are faster (power(in,3), about 0.3 s). Constant speed (linear) is only for things that run on, such as a turning circle.
- One thing leads, the others follow 0.05 to 0.15 s later. Not everything at the same moment, and not every layer with another preset: one or two kinds of entrance per project.
- Anticipation and overshoot: a shape first goes a little the other way, then beyond its goal, then rests: bezier(0.7,-0.4,0.2,1.4).
- Weight: stretch while something falls (sy 1.2, sx 0.85), squash at the impact (sy 0.7, sx 1.3), then elastic(out) back to 1.
- At rest let something small go on: a slow camera push (set_camera move), loop float with amount 0.3, a drifting background.

# Own graphs
A keyframe list is a graph: "ease" shapes each part of it. Look at the result with show_graph; compare candidates with show_graph {"eases":[...]}. bezier(x1,y1,x2,y2) is as in CSS; y below 0 or above 1 goes beyond the ends.
- Snap and settle: bezier(0.1,1.6,0.3,1). Slow, fast, slow: power(inOut,4). Whip: expo(inOut). Mechanical: steps(6).
- Speed ramp of a value: keys at 0, 0.2, 0.8 and 1 s, with small changes in the outer parts and a large one in the middle.
- In presets the same easings are "ease" of "in" and "out". The preset "custom" takes your own hidden state: {"preset":"custom","unit":"char","duration":0.6,"stagger":0.04,"order":"center","ease":"bezier(0.1,1.6,0.3,1)","from":{"y":200,"scale":0.4,"rotation":25,"opacity":0,"blur":12}}
- For motion that depends on the letter or on time in a formula, use "code".

# A ball that falls and squashes
[{"type":"shape","shape":"ellipse","name":"Ball","w":220,"h":220,"fill":"#e4572e","end":3,"keyframes":{"y":[{"t":0,"v":-700,"ease":"power(in,2)"},{"t":0.4,"v":0},{"t":3,"v":0}],"sy":[{"t":0,"v":1.2},{"t":0.39,"v":1.2,"ease":"easeOut"},{"t":0.46,"v":0.65,"ease":"elastic(out)"},{"t":1.3,"v":1}],"sx":[{"t":0,"v":0.88},{"t":0.39,"v":0.88,"ease":"easeOut"},{"t":0.46,"v":1.35,"ease":"elastic(out)"},{"t":1.3,"v":1}]}}]

# A line that draws itself, with something at its tip
Same ease and duration for trimEnd and for "follow":
[{"type":"shape","shape":"path","name":"Route","closed":false,"nodes":[{"x":-600,"y":200,"ox":300,"oy":0},{"x":600,"y":-200,"ix":-300,"iy":0}],"stroke":"#e4572e","strokeWidth":14,"round":true,"end":5,"keyframes":{"trimEnd":[{"t":0,"v":0,"ease":"power(inOut,3)"},{"t":1.5,"v":1}]}},{"type":"shape","shape":"triangle","name":"Tip","w":60,"h":60,"fill":"#ffffff","end":5,"follow":{"path":"Route","duration":1.5,"ease":"power(inOut,3)"}}]
"turn" points a layer into its direction; its right side is the front, so an arrow fits.

# Charts
A bar grows from its foot when h goes from 1 to H and y from FOOT to FOOT - H / 2 with the same ease. A ring is an ellipse without fill, with a thick stroke and trimEnd from 0 to the share. A number counts with "text": "{n}%" and "counter": {"to": 72, "duration": 1.4}. FOOT 300, H 400:
[{"type":"shape","shape":"rect","name":"Bar","w":140,"h":400,"radius":10,"x":-300,"fill":"#5b8def","end":5,"keyframes":{"h":[{"t":0,"v":1,"ease":"back(out,1.4)"},{"t":0.8,"v":400}],"y":[{"t":0,"v":300,"ease":"back(out,1.4)"},{"t":0.8,"v":100}]}},{"type":"shape","shape":"ellipse","name":"Ring","w":380,"h":380,"x":400,"fill":null,"stroke":"#ffb703","strokeWidth":50,"round":true,"end":5,"keyframes":{"trimEnd":[{"t":0,"v":0,"ease":"power(inOut,4)"},{"t":1.4,"v":0.72}]}},{"type":"text","name":"Share","text":"{n}%","counter":{"to":72,"duration":1.4,"ease":"power(inOut,4)"},"font":"Archivo Black","weight":400,"size":100,"x":400,"end":5,"in":"fade"}]

# Name of a person over a video
[{"type":"shape","shape":"rect","name":"Plate","w":560,"h":120,"x":-600,"y":380,"fill":"#e4572e","start":0.3,"end":4,"in":{"preset":"wipe","duration":0.5},"out":{"preset":"wipe","duration":0.35}},{"type":"text","name":"Person","text":"Mina Park","align":"left","size":56,"weight":800,"x":-850,"y":380,"start":0.5,"end":3.8,"in":{"preset":"up","unit":"layer"},"out":{"preset":"fade","unit":"layer","duration":0.2}}]

# Picture or video inside letters
Add the text, then the video with "mask": {"layer": "name of the text"}, both with the same start and end. Heavy fonts (Anton, Archivo Black) with "fitWidth": 0.9 show the most.`,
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
"follow" writes keyframes for x and y along a shape, see recipes.
Colors are written "#rrggbb". A group such as shadow has to be switched on before it can have keyframes; both may be in the same call.
A line that draws itself: a shape with stroke and strokeWidth, and keyframes trimEnd 0 to 1.`,
  code: () => `# Motion code ("code": {"source": ..., "unit": "char"})
A small language that calculates how each letter (word, line) is moved. One assignment per line, # starts a comment, "param name = default, min, max" makes a slider for the user. if (…) { } else { } and and/or/not exist. There are no loops and no other access. The names under Read, Set and Functions are taken, so call a param "jump", not "height".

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
"flight": the camera visits layers one after the other. Make one text layer per word or phrase, all lasting to the end, then {"flight":{"layers":[ids],"layout":"tumble","travel":0.6,"fill":0.7,"overview":true}}. It visits them in the order of the ids. It begins when the first of them appears, and before that the camera stays as it was; "from" and "to" set other times, so a flight can be one scene of several. Copies of a layer are not counted for its frame, and "radial" leaves the middle of it empty, so do not visit such a word. The layout places the layers; "keep" uses their own positions, which then should lie apart from each other, also outside of the canvas.
"pinned" layers stay on the screen. {"reset":true} brings the camera back.`,
  fonts: ({ own, builtin, system }) => `# Fonts
Always there: ${builtin.join(', ')}
Weights: Inter 400 700 800, Space Grotesk 400 700, Playfair Display 400 800, JetBrains Mono 400 700, Noto Sans KR 400 700 900, Nanum Myeongjo 400 800. All others: 400.
Korean text: Noto Sans KR, Black Han Sans, Do Hyeon, Jua, Nanum Myeongjo, Nanum Pen Script.
${own.length ? `Added by the user: ${own.join(', ')}` : 'The user has added no fonts. add_files takes .ttf, .otf, .woff and .woff2.'}
${system.length ? `Installed on this computer: ${system.slice(0, 400).join(', ')}` : ''}`,
}
