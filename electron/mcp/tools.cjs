// What an AI can do with Kinetype: the tools, their arguments, and the check of these arguments. No Electron and no other files,
// because the bridge for programs such as Claude Desktop runs from a copy of this folder. src/ai.ts carries the tools out.

const IN_OUT = ['fade', 'type', 'rise', 'fall', 'up', 'left', 'right', 'pop', 'elastic', 'drop', 'slam', 'blur', 'flip', 'door', 'spin', 'swing', 'scatter', 'spread', 'gather', 'stretch', 'scramble', 'glitch', 'zipper', 'roll', 'lean', 'squash', 'vortex', 'surf', 'neon', 'zoom', 'wipe', 'draw']
const LOOPS = ['wave', 'float', 'pulse', 'beat', 'shake', 'boil', 'sway', 'turn', 'jump', 'jelly', 'breathe', 'ripple', 'heart', 'hang', 'slot', 'twitch', 'flicker', 'blink', 'rainbow', 'karaoke']
const EFFECTS = ['block', 'long', 'split', 'glitch', 'echo', 'stack', 'radial', 'highlight', 'box', 'underline', 'strike', 'circle', 'neon', 'drop', 'sticker', 'choppy']
const TEMPLATES = ['blank', 'title', 'flight', 'badge', 'words', 'lower', 'logo', 'lyric', 'loop', 'count', 'quote', 'block', 'glitch', 'window', 'trail']
const SHAPES = ['rect', 'ellipse', 'triangle', 'star', 'polygon', 'line', 'arrow', 'heart', 'cross', 'bubble', 'path']
const CLIP_PRESETS = ['fade', 'wipe', 'left', 'zoom', 'blur', 'spin'], COVERS = ['wipe', 'stripes', 'iris', 'flash']
const TOPICS = ['basics', 'design', 'recipes', 'motions', 'effects', 'easing', 'keyframes', 'code', 'camera', 'fonts']
const EASE = '^(linear|hold|easeIn|easeOut|easeInOut|expoOut|expoInOut|backOut|elasticOut|bounceOut|(power|expo|back|elastic|bounce)(\\((in|out|inOut)(,-?[0-9.]+)*\\))?|(steps|bezier)\\(-?[0-9.]+(,-?[0-9.]+)*\\))$'

// Checked, but not sent: the list of the tools lies in the memory of the AI all the time, so it holds only what helps to write a call.
const quiet = (o, hidden) => { for (const [k, value] of Object.entries(hidden)) Object.defineProperty(o, k, { value }); return o }
const WIDE = 1000
const num = (minimum, maximum, description) => {
  const o = { type: 'number' }, tell = {}, hide = {}
  // Limits that nobody reaches by accident are not worth their words.
  ;(Math.abs(minimum) >= WIDE ? hide : tell).minimum = minimum
  ;(Math.abs(maximum) >= WIDE ? hide : tell).maximum = maximum
  return quiet({ ...o, ...tell, ...(description && { description }) }, hide)
}
const int = (minimum, maximum, description) => Object.assign(num(minimum, maximum, description), { type: 'integer' })
const str = (maxLength, description) => quiet({ type: 'string', ...(description && { description }) }, { maxLength })
/** The same schema, told in short: `says` stands in for it. Mistakes are still answered with what is possible. */
const brief = (schema, type, description) => quiet({ type, description }, Object.fromEntries(Object.entries(schema).filter(([k]) => k !== 'type' && k !== 'description')))
const one = (list, description) => ({ type: 'string', enum: list, ...(description && { description }) })
const yes = (description) => ({ type: 'boolean', ...(description && { description }) })
const obj = (properties, required = [], description) => ({ type: 'object', properties, ...(required.length && { required }), additionalProperties: false, ...(description && { description }) })
const list = (items, maxItems, description) => ({ type: 'array', items, maxItems, ...(description && { description }) })
const or = (anyOf, description) => ({ anyOf, ...(description && { description }) })
const none = { type: 'null' }
const color = quiet({ type: 'string', description: '#rrggbb' }, { pattern: '^#[0-9a-fA-F]{6}$' })
const ease = quiet({ type: 'string', description: 'Such as "easeOut", "back(out,1.7)", "bezier(0.6,0,0.4,1)"' }, { pattern: EASE })
const unit = one(['char', 'word', 'line', 'layer'])
const BIG = 100000

const paint = or([color, none, obj({ color, color2: or([color, none], 'Second color makes a gradient'), angle: num(-3600, 3600), kind: one(['linear', 'radial', 'conic']), mid: list(obj({ at: num(0, 1), color }, ['at', 'color']), 12) }, ['color'])])
const keyframes = { type: 'object', additionalProperties: list(obj({ t: num(0, 3600), v: or([num(-1e7, 1e7), color]), ease }, ['t', 'v']), 500) }
const motion = (names) => obj({ preset: one(names), duration: num(0.01, 60, 'Seconds per unit'), stagger: num(0, 10, 'Seconds between units'), delay: num(0, 600), unit, order: one(['forward', 'reverse', 'center', 'random']), ease, amount: num(0, 10),
  from: obj({ x: num(-BIG, BIG), y: num(-BIG, BIG), scale: num(0, 50), rotation: num(-3600, 3600), opacity: num(0, 1), blur: num(0, 500), clip: yes() }, [], 'Hidden state, only for the preset "custom"') }, ['preset'])
const inOut = or([one(IN_OUT), motion([...IN_OUT, 'custom']), none])
const looped = or([one(LOOPS), obj({ preset: one(LOOPS), speed: num(0, 60), amount: num(0, 10), stagger: num(0, 10), unit, color }, ['preset']), none])
const place = { x: num(-BIG, BIG, 'Pixels right of the center'), y: num(-BIG, BIG, 'Pixels below the center'), z: num(-BIG, BIG, 'Depth, larger is farther') }
const node = obj({ x: num(-BIG, BIG), y: num(-BIG, BIG), ix: num(-BIG, BIG), iy: num(-BIG, BIG), ox: num(-BIG, BIG), oy: num(-BIG, BIG) }, ['x', 'y'])

const layer = obj({
  id: str(60, 'Id of an existing layer to change. Leave it out to add a layer.'), ids: { ...list(str(60), 500, 'Several existing layers that get the same change'), minItems: 1 },
  type: one(['text', 'shape', 'image', 'video'], 'Only for a new layer. A video can also be a sound clip.'),
  name: str(120), start: num(0, 3600, 'Seconds'), end: num(0.02, 3600, 'Seconds'),
  row: str(60, 'Layers with the same row share a line of the timeline'), visible: yes(), pinned: yes('Stays on the screen when the camera moves'), to: one(['front', 'back'], 'Moves the layer in front of or behind all others'),
  text: str(5000, 'Text. \\n starts a line. *Words* between asterisks get the accent color. {n} is the counting number.'),
  fitWidth: num(0.05, 2, 'Text: sets the size so that the text takes this share of the width of the canvas, for example 0.9'),
  font: str(120), size: num(1, 5000, 'Pixels'), weight: int(100, 900), italic: yes(), align: one(['left', 'center', 'right']), lineHeight: num(0.3, 5), letters: one(['as', 'upper', 'lower']),
  accent: or([color, none]),
  shape: one(SHAPES), w: num(1, BIG), h: num(1, BIG), radius: num(0, BIG, 'Corner radius'), points: int(3, 60), nodes: list(node, 500, 'For the shape "path": points in pixels from its center, with handles in (ix, iy) and out (ox, oy)'), closed: yes(),
  asset: str(60, 'For an image or a video: the id that add_files returned'),
  trim: num(0, 86400, 'Video: second of the file where the clip begins. Several layers can show different parts of the same file.'), speed: num(0, 10, 'Video: 2 is twice as fast, 0.5 slow motion, 0 holds one picture. Changing only the speed keeps the part and changes the length.'), reverse: yes('Video: plays backwards'),
  volume: num(0, 4, 'Video: 1 is as recorded. Keyframes are possible.'), muted: yes(), fadeIn: num(0, 600, 'Video: seconds in which the sound gets louder'), fadeOut: num(0, 600), keepPitch: yes('Video: voices keep their pitch at another speed'), soundOnly: yes('Video: heard but not seen'),
  adjust: or([one(['none', 'vivid', 'soft', 'film', 'warm', 'cold', 'mono', 'sepia', 'night']), none, obj({ brightness: num(0, 5), contrast: num(0, 5), saturation: num(0, 5), hue: num(-360, 360), sepia: num(0, 1) })], 'Image or video: color correction, a ready look or values (1 is normal, hue and sepia 0)'),
  crop: or([none, obj({ l: num(0, 0.95), t: num(0, 0.95), r: num(0, 0.95), b: num(0, 0.95) })], 'Image or video: shares cut off at the edges. w and h are the size of what stays, so adapt them.'),
  fill: paint, stroke: color, strokeWidth: num(0, 2000), dash: num(0, 5000), gap: num(0, 5000), march: num(-5000, 5000), round: yes(),
  ...place, scale: num(-100, 100), sx: num(-100, 100, 'Stretch sideways'), sy: num(-100, 100, 'Stretch upright'), rotation: num(-36000, 36000, 'Degrees'), skew: num(-89, 89), opacity: num(0, 1), blur: num(0, 500), tracking: num(-1000, 5000, 'Letter spacing in pixels'),
  bend: num(-720, 720, 'Degrees of an arc'), along: num(-BIG, BIG, 'Shift along the curve, in pixels'), mix: num(0, 1, 'Blend to the color "tint"'), tint: color, fx: num(0, 10, 'Strength of the effects'), trimStart: num(0, 1), trimEnd: num(0, 1), trimShift: num(-100, 100),
  in: { ...inOut, description: 'Entrance: a preset name or an object' }, loop: { ...looped, description: 'Motion that repeats' }, out: brief(inOut, ['string', 'object', 'null'], 'Exit: a preset name or an object, as "in"'),
  more: list(obj({ phase: one(['in', 'loop', 'out']), motion: brief(or([one([...IN_OUT, ...LOOPS]), motion([...IN_OUT, 'custom']), obj({ preset: one(LOOPS), speed: num(0, 60), amount: num(0, 10), stagger: num(0, 10), unit, color }, ['preset'])]), ['string', 'object'], 'As "in" or "loop"') }, ['phase', 'motion']), 10, 'Further motions on top. Replaces the list.'),
  effects: list(one(EFFECTS), 16, 'Effects to switch on'), effectsOff: list(one(EFFECTS), 16, 'Effects to switch off'),
  shadow: or([none, obj({ color, blur: num(0, 1000), x: num(-5000, 5000), y: num(-5000, 5000) })]),
  depth: or([none, obj({ size: num(0, 5000), angle: num(-3600, 3600), color })]),
  split: or([none, obj({ size: num(0, 2000), angle: num(-3600, 3600), a: color, b: color, jitter: num(0, 1) })]),
  copies: or([none, obj({ count: int(1, 60), x: num(-BIG, BIG), y: num(-BIG, BIG), rotation: num(-3600, 3600), radius: num(0, BIG), scale: num(0, 10), fade: num(0, 1), delay: num(0, 10), color: or([color, none]), outline: yes() })]),
  mark: or([none, obj({ kind: one(['highlight', 'box', 'underline', 'strike', 'circle']), color, size: num(0, 5), pad: num(0, 2000), radius: num(0, 2000), grow: num(0, 60), delay: num(0, 600), words: yes('Only the *accent* words') }, ['kind'])]),
  counter: or([none, obj({ from: num(-1e12, 1e12), to: num(-1e12, 1e12), delay: num(0, 600), duration: num(0, 600), ease, decimals: int(0, 6), format: one(['plain', 'comma', 'clock']) })], 'Fills {n} in the text with a running number'),
  path: or([none, obj({ kind: one(['arc', 'circle', 'wave']), radius: num(1, BIG), inside: yes(), height: num(-BIG, BIG), length: num(10, BIG), lift: num(-5000, 5000), fit: yes('Circle: choose the radius so that the text goes around exactly once') }, ['kind'])], 'Curve that the text follows. The bend of an arc is "bend".'),
  mask: or([none, obj({ layer: str(60, 'Id of the layer that is the window'), invert: yes() }, ['layer'])], 'Shows this layer only inside another one, which is not drawn itself'),
  blend: one(['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'lighter']),
  choppy: num(0, 60, 'Pictures per second for a stop motion look, 0 is smooth'),
  code: or([none, obj({ name: str(80), source: str(20000), unit, values: { type: 'object', additionalProperties: num(-1e9, 1e9) } }, ['source'])], 'Motion as code. Read get_reference "code" first.'),
  bits: { type: 'object', additionalProperties: or([none, obj({ x: num(-BIG, BIG), y: num(-BIG, BIG), rotation: num(-3600, 3600), scale: num(0, 50), opacity: num(0, 1), color: or([color, none]), font: or([str(120), none]) })]), description: 'Single letters changed by hand, by their number from 0' },
  follow: obj({ path: str(120, 'Id or name of a shape layer; it may be made in the same call'), start: num(0, 3600, 'Seconds from the start of this layer'), duration: num(0.05, 3600), ease, from: num(-100, 100, 'Share of the way, 0 is its beginning'), to: num(-100, 100, '1 is its end; around a closed shape 2 goes around twice'), turn: yes('Points into the direction of the movement') }, ['path'], 'Moves this layer along the outline of a shape. Writes keyframes for x and y. With the same ease and duration as trimEnd of that shape it leads the line that draws itself.'),
  keyframes: { ...keyframes, description: 'By property: [{t, v, ease}]. t counts from the start of the layer. Replaces the keyframes of that property; [] removes them.' },
})

const background = obj({ type: one(['solid', 'gradient', 'transparent']), color, color2: color, angle: num(-3600, 3600), kind: one(['linear', 'radial', 'conic']), pattern: or([none, obj({ kind: one(['dots', 'grid', 'stripes', 'checker', 'rays', 'glow']), color, opacity: num(0, 1), size: num(8, 2000), speed: num(-2000, 2000), angle: num(-3600, 3600) }, ['kind'])]) })
const canvas = { name: str(120), width: int(16, 8192), height: int(16, 8192), fps: num(1, 120), duration: num(0.1, 3600, 'Seconds'), background }

const reads = { readOnlyHint: true, openWorldHint: false }, writes = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
// Everything of a layer that lyrics can share.
const SHARED = brief(obj(Object.fromEntries(Object.entries(layer.properties).filter(([k]) => !['id', 'ids', 'text', 'nodes', 'bits'].includes(k)))), 'object', 'Settings that all entries of this call share, such as font, fill, in, start, end. An entry can set its own instead. What does not fit the type of a layer is left out.')
const STYLE_FULL = obj(Object.fromEntries(Object.entries(layer.properties).filter(([k]) => !['id', 'ids', 'type', 'name', 'start', 'end', 'row', 'text', 'fitWidth', 'follow', 'shape', 'w', 'h', 'radius', 'points', 'nodes', 'closed', 'asset', 'bits', 'to'].includes(k))))
const STYLE = brief(STYLE_FULL, 'object', 'Look and motion of all lines, with the same settings as in set_layers: font, size, fill, y, in, out, loop ("karaoke" fills the letters), effects, shadow ...')
const TOOLS = [
  { name: 'get_reference', title: 'Read the reference', annotations: reads, description: 'Explains Kinetype: coordinates and layers (basics), colors, fonts and timing that fit together (design), scenes, charts and weight (recipes), entrance, loop and exit presets, effects, easing, keyframes, motion code, camera, fonts. Read "basics" before the first change.', inputSchema: obj({ topic: one(TOPICS) }, ['topic']) },
  { name: 'get_project', title: 'Read the project', annotations: reads, description: 'The open project: canvas, background, camera, beat, and a list of the layers with their measured size. Give ids to get every setting of these layers.', inputSchema: obj({ layers: list(str(60), 100, 'Ids to show in full') }) },
  { name: 'show_frames', title: 'Look at frames', annotations: reads, description: 'Pictures of the project, as one image with the times written in. Give times, or from, to and count for evenly spaced pictures: 8 to 12 pictures within one second show how a motion or a transition runs. Use it after changes to check position, size, overlap and timing.', inputSchema: obj({ times: { ...list(num(0, 3600), 24, 'Seconds'), minItems: 1 }, from: num(0, 3600), to: num(0, 3600), count: int(2, 24, 'Default: 9'), width: int(160, 1600, 'Width of one picture in pixels. Default: as large as fits.') }) },
  { name: 'show_graph', title: 'Look at graphs', annotations: reads, description: 'Draws curves, to check a motion you made: the values of a layer or of the camera over time, with the keyframes marked, or easings on their own. Use it for custom easings (does it overshoot, how long does it rest) and before exporting.', inputSchema: obj({ layer: str(60, 'Id of a layer, or "camera"'), properties: list(str(60), 8, 'Default: all that have keyframes'), eases: { ...list(ease, 12, 'Easings to compare'), minItems: 1 } }) },
  { name: 'check_project', title: 'Check the project', annotations: reads, description: 'Finds mistakes by measuring: texts that reach beyond the canvas, lie on top of each other, are too small, too short to read or hard to see on what is behind them, and times in which nothing is shown. Also says what could look better: things that are almost in line, arrive all at once, move stiffly or stand still for long. Call it when a design is finished, then correct what is not on purpose.', inputSchema: obj({}) },
  { name: 'new_project', title: 'Start a new project', annotations: { ...writes, destructiveHint: true }, description: 'Opens a new project, empty or from a template. If the open project has unsaved changes, Kinetype asks the user first and this waits for the answer.', inputSchema: obj({ template: one(TEMPLATES), ...canvas }) },
  { name: 'set_project', title: 'Change the project', annotations: writes, description: 'Changes the canvas, background, finish, beat, markers and music. Only what is given changes.', inputSchema: obj({ ...canvas, look: obj({ grain: num(0, 1), vignette: num(0, 1), scanlines: num(0, 1) }),
    beat: or([none, obj({ snap: yes(), parts: { ...list(obj({ at: num(0, 3600, 'Seconds'), bpm: num(20, 400), beats: int(1, 32), unit: { type: 'integer', enum: [1, 2, 4, 8, 16] }, div: int(0, 8, 'Steps per beat; 0 only bars'), swing: num(0, 1), hits: or([none, { type: 'string', pattern: '^[01]{1,256}$' }], 'One 0 or 1 per step of a bar') }, ['bpm']), 100), minItems: 1 } }, ['parts'])], 'Tempo and time signature. Several parts change the beat on the way.'),
    markers: list(num(0, 3600), 5000), audio: or([none, obj({ start: num(-3600, 3600), trim: num(0, 3600), volume: num(0, 1), fadeOut: num(0, 60) })], 'Settings of the music, or null to remove it'),
    keyframes: { ...keyframes, description: 'Keyframes of the background and finish, for example "background.color"' } }) },
  { name: 'get_beats', title: 'Read the beat', annotations: reads, description: 'Times of the beats and markers. Start layers on them. With detect, finds the tempo and the beats in the music without changing the project.', inputSchema: obj({ from: num(0, 3600), to: num(0, 3600), detect: yes() }) },
  { name: 'listen_to_music', title: 'Listen to the music', annotations: { ...writes, idempotentHint: true }, description: 'Finds what is sung or spoken in the music of the project, and when: phrases with times, and the loudness of every second. Runs on the computer of the user and takes about as long as the music; call it again until it is finished. The first time Kinetype asks the user for a download. Words can be misheard: correct them from the context, or ask the user for the lyrics. Then call set_lyrics, or sync_lyrics if the lyrics are already in the project.', inputSchema: obj({ language: str(20, 'Code such as ko, en, ja, zh, es. Only if it is known; leave it out for songs with several languages'), again: yes('Listens anew, for example with another language'), cancel: yes('Stops listening') }) },
  { name: 'set_lyrics', title: 'Add lyrics in time', annotations: writes, description: 'Adds the lyrics as text layers that appear when they are sung. Give the lines in the order of the song, with correct words: they are matched with what listen_to_music heard, so no times are needed. Repeated choruses must be written out. The result lists the times and which lines were unsure. All lines share one row and can be restyled with set_layers.', inputSchema: obj({
    lines: { ...list(or([str(500), obj({ text: str(500), start: num(0, 3600, 'Seconds in the project. Only to correct a time'), end: num(0, 3600) }, ['text'])]), 500), minItems: 1 }, split: one(['line', 'word'], 'word shows one word at a time, each when it is sung. Default: line'),
    style: STYLE, lead: num(0, 2, 'Seconds that a text appears before it is sung. Default: 0.05'), hold: num(0, 10, 'Seconds that a text stays after it was sung, if nothing follows. Default: 0.4'), replace: yes('Removes the lyrics that are there. Default: true') }, ['lines']) },
  { name: 'sync_lyrics', title: 'Move written lyrics into time', annotations: writes, description: 'For lyrics that are already in the project as text layers: moves them to the time when they are sung, after listen_to_music. Font, colors, place and motion stay; only start and end change, and keyframes that span a layer are stretched with it. Texts that stood next to each other stay visible together. If one layer holds several lines, split shows them one after another. Add motion afterwards with set_layers.', inputSchema: obj({
    layers: { ...list(str(80), 1500), minItems: 1, description: 'Ids in the order of the song. Default: every unlocked text that is heard in the music; all others, such as titles, stay as they are' },
    split: one(['line', 'word'], 'Makes one layer of every line or word. Default: layers stay whole'), place: one(['layer', 'block'], 'For split texts. layer: one after another at the place of the whole text (default for line). block: each at its place in the text, staying until the whole text was sung (default for word)'),
    lead: num(0, 2, 'Seconds that a text appears before it is sung. Default: 0.05'), hold: num(0, 10, 'Seconds that a text stays after it was sung, if nothing follows. Default: 0.4') }) },
  { name: 'set_layers', title: 'Add or change layers', annotations: writes, description: 'Adds layers (no id) and changes layers (with id), all in one step that the user can undo. Only the given settings of an existing layer change. New layers go on top, the last one in front.', inputSchema: obj({ layers: { ...list(layer, 200), minItems: 1 }, defaults: SHARED }, ['layers']) },
  { name: 'arrange_layers', title: 'Arrange layers', annotations: writes, description: 'Places and times several existing layers at once, from their measured sizes, so nothing has to be calculated. For cards or list entries of several layers, make all of them at the same place, then give each one as a list of ids. layout: row, column or grid, with a gap, in the order of ids. Without layout they stay together as a group that can be moved (x, y for its center; dx, dy by a distance), scaled, and fitted into a share of the canvas. Times: shift or start move the whole group, stagger or beats let one begin after the other. copy: does all of it with copies, for example to use a scene again. Keyframes move along.', inputSchema: obj({
    ids: { ...list(brief(or([str(60), { ...list(str(60), 100), minItems: 1 }]), ['string', 'array'], 'An id, or a list of ids that stay together'), 500, 'In the order in which they are placed and begin. [[card, icon, caption], [card, icon, caption]] moves each card as one piece'), minItems: 1 }, layout: one(['row', 'column', 'grid']), gap: num(-5000, 5000, 'Pixels between them. Default: 4% of the short side'), gapY: num(-5000, 5000, 'Grid: between its rows, if different'), columns: int(1, 100), align: one(['start', 'center', 'end'], 'Row: tops, middles or bottoms in line. Column and grid: left, center, right'),
    x: num(-BIG, BIG, 'Center of the group. Default: where it is'), y: num(-BIG, BIG), dx: num(-BIG, BIG), dy: num(-BIG, BIG), scale: num(0.01, 100), fitWidth: num(0.05, 5, 'Scales the group to this share of the width of the canvas'), fitHeight: num(0.05, 5, 'With both, the whole group fits into them'),
    start: num(0, 3600, 'Seconds: when the first one begins'), shift: num(-3600, 3600, 'Seconds'), stagger: num(0, 60, 'Seconds between the starts'), beats: int(1, 64, 'Starts on the beat, one every so many beats'), ends: one(['keep', 'move'], 'With stagger or beats. keep: all end as before (default). move: each keeps its length'), copy: yes() }, ['ids']) },
  { name: 'edit_clips', title: 'Edit clips', annotations: writes, description: 'Cuts videos and sound clips like a video editor; also works on other layers. What follows in the same row moves along, so no gaps appear. Steps run in order, as one step for undo. split: id and time or times. cut: takes the part between from and to out of a clip. remove: ids, and closes the gap. speed: ids and speed. freeze: holds the picture at time for seconds. join: plays ids one after the other in one row, from time. transition: lets each of ids go over into the next clip of its row, with preset and seconds. detach_sound, fill, fit (size on the canvas): ids. All times are seconds of the project, as they are when the step runs.', inputSchema: obj({ steps: { ...list(obj({ do: one(['split', 'cut', 'remove', 'speed', 'freeze', 'join', 'transition', 'detach_sound', 'fill', 'fit']), id: str(60), ids: { ...list(str(60), 200), minItems: 1 }, time: num(0, 3600), times: { ...list(num(0, 3600), 200), minItems: 1 }, from: num(0, 3600), to: num(0, 3600), speed: num(0.1, 10), seconds: num(0.05, 600), preset: one(CLIP_PRESETS) }, ['do']), 100), minItems: 1 } }, ['steps']) },
  { name: 'add_transition', title: 'Change scenes', annotations: writes, description: 'Covers the whole canvas at one moment with moving shapes, so that one scene can be replaced by the next behind them. End the layers of the old scene at this time and start those of the new one there. wipe: colored panels run through, one per color. stripes: bars one after the other. iris: a shape grows over everything and shrinks away. flash: a short white picture. For a soft change between two videos use edit_clips instead.', inputSchema: obj({ time: num(0, 3600, 'When the canvas is covered'), kind: one(COVERS), duration: num(0.1, 10, 'Seconds for all of it. Default: 1, flash 0.5'), colors: { ...list(color, 6, 'The last one is in front. Take them from the design.'), minItems: 1 }, angle: num(-360, 360, 'wipe and stripes: 0 runs to the right, 90 down, 30 slanted'), shape: one(SHAPES.filter((s) => !['line', 'path', 'arrow'].includes(s)), 'iris: ellipse by default') }, ['time', 'kind']) },
  { name: 'delete_layers', title: 'Delete layers', annotations: { ...writes, destructiveHint: true }, description: 'Deletes layers. The user can undo it.', inputSchema: obj({ ids: { ...list(str(60), 1000), minItems: 1 } }, ['ids']) },
  { name: 'set_camera', title: 'Move the camera', annotations: writes, description: 'Sets the camera, its keyframes, a ready move, or a flight from layer to layer.', inputSchema: obj({
    ...place, zoom: num(0.01, 100), rotation: num(-36000, 36000), shake: num(0, 2000), dof: num(0, 100, 'Depth of field'), focus: num(-BIG, BIG, 'Depth that is sharp'), keyframes: { ...keyframes, description: 'By property (x, y, z, zoom, rotation, shake, dof, focus). t is the project time.' }, reset: yes('First back to rest, without keyframes'),
    move: obj({ kind: one(['push', 'pull', 'drift', 'orbit', 'beats', 'hit']), strength: num(0, 10), time: num(0, 3600, 'Only for "hit"') }, ['kind']),
    flight: obj({ layers: { ...list(str(60), 200, 'Ids to visit'), minItems: 1 }, layout: one(['keep', 'row', 'stairs', 'tumble', 'spiral', 'depth'], 'Places the layers first; "keep" leaves them'), travel: num(0.05, 10, 'Seconds of one trip'), fill: num(0.05, 1, 'Share of the frame that a layer fills'), ease, overview: yes('Ends with a view of everything'), stay: yes('Layers stay visible to the end of the flight'), from: num(0, 3600, 'When the flight begins. Default: when its first layer appears. Before that the camera is as it was.'), to: num(0, 3600, 'When it ends; the camera then cuts back. Default: end of the project') }, ['layers']) }) },
  { name: 'add_files', title: 'Add files', annotations: writes, description: 'Puts images, videos, music or fonts from this computer into the project. Images and videos are only stored; use their id in set_layers to show them. An unusual video format is converted, which can take minutes.', inputSchema: obj({ paths: { ...list(str(1000, 'Full path'), 20), minItems: 1 }, sounds: one(['music', 'clips'], 'music (normal): a sound file becomes the one music track. clips: sound files are stored like videos, for sound effects and voices.') }, ['paths']) },
  { name: 'undo', title: 'Undo', annotations: writes, description: 'Takes back the last steps, also those of the user. redo brings them back.', inputSchema: obj({ steps: int(1, 50), redo: yes() }) },
  { name: 'play', title: 'Play or go to a time', annotations: writes, description: 'Moves the playhead in the window of the user, and plays from there if wanted.', inputSchema: obj({ time: num(0, 3600), play: yes() }) },
  { name: 'list_projects', title: 'List the library', annotations: reads, description: 'Projects in the library of the user.', inputSchema: obj({ search: str(100) }) },
  { name: 'open_project', title: 'Open a project', annotations: { ...writes, destructiveHint: true }, description: 'Opens a project of the library. If the open project has unsaved changes, Kinetype asks the user first.', inputSchema: obj({ project: str(1000, 'As in list_projects') }, ['project']) },
  { name: 'save_project', title: 'Save the project', annotations: writes, description: 'Saves to the file of the project. A new project becomes a new file in the library.', inputSchema: obj({}) },
  { name: 'export_video', title: 'Export a video', annotations: writes, description: 'Starts an export into the folder Kinetype in the Videos folder of the user. It never overwrites a file. Ask export_status how far it is.', inputSchema: obj({ format: one(['mp4', 'webm', 'prores', 'png'], 'webm, prores and png keep transparency. png is one picture per frame.'), height: int(144, 4320, 'Length of the short side, 1080 by default'), fps: num(1, 120), motionBlur: yes('8 times slower') }) },
  { name: 'export_status', title: 'Check the export', annotations: reads, description: 'How far the export is, and the path of the finished file.', inputSchema: obj({ cancel: yes('Stops the export') }) },
]

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
/** Checks a value against the part of JSON Schema that is used above. Returns what is wrong, in words, or null. */
function check(s, v, at = '') {
  const name = at || 'The arguments', kind = typeOf(v)
  if (s.anyOf) {
    const errors = s.anyOf.map((q) => check(q, v, at))
    if (errors.includes(null)) return null
    // The answer of the alternative with the right type says the most.
    const same = s.anyOf.findIndex((q) => q.type === kind)
    return same >= 0 ? errors[same] : `${name}: ${kind} does not fit. Use ${s.anyOf.map((q) => q.type).join(' or ')}.`
  }
  if (s.type === 'integer' ? !Number.isInteger(v) : s.type !== kind || (kind === 'number' && !Number.isFinite(v))) return `${name} must be ${s.type === 'integer' ? 'a whole number' : `of type ${s.type}`}.`
  if (s.enum && !s.enum.includes(v)) return `${name}: "${String(v).slice(0, 60)}" is not known. Use one of: ${s.enum.join(', ')}.`
  if (kind === 'number' && (v < s.minimum || v > s.maximum)) return `${name} must be from ${s.minimum} to ${s.maximum}.`
  if (kind === 'string' && v.length > s.maxLength) return `${name} is too long. At most ${s.maxLength} characters.`
  if (kind === 'string' && s.pattern && !new RegExp(s.pattern).test(v)) return `${name}: "${v.slice(0, 60)}" does not fit.${s.description ? ` ${s.description}` : ''}`
  if (kind === 'array') {
    if (v.length > s.maxItems) return `${name} has too many entries. At most ${s.maxItems}.`
    if (v.length < (s.minItems ?? 0)) return `${name} is empty.`
    for (let i = 0; i < v.length; i++) { const e = check(s.items, v[i], `${at}[${i}]`); if (e) return e }
  }
  if (kind === 'object') {
    const props = s.properties ?? {}
    for (const k of s.required ?? []) if (!Object.hasOwn(v, k)) return `${at ? `${at}: ` : ''}"${k}" is missing.`
    for (const [k, x] of Object.entries(v)) {
      const q = Object.hasOwn(props, k) ? props[k] : s.additionalProperties
      if (!q) return `${at ? `${at}: ` : ''}"${k}" is not known. Use: ${Object.keys(props).join(', ') || 'nothing'}.`
      const e = check(q, x, at ? `${at}.${k}` : k)
      if (e) return e
    }
  }
  return null
}

module.exports = { TOOLS, check, IN_OUT, LOOPS, EFFECTS, TEMPLATES, SHAPES, TOPICS, CLIP_PRESETS, COVERS, EASE }
