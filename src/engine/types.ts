export type AnimProp = 'x' | 'y' | 'z' | 'scale' | 'sx' | 'sy' | 'rotation' | 'skew' | 'opacity' | 'blur' | 'tracking' | 'bend' | 'along' | 'mix' | 'fx' | 'trimStart' | 'trimEnd' | 'trimShift'
export const ANIM_PROPS: AnimProp[] = ['x', 'y', 'z', 'scale', 'sx', 'sy', 'rotation', 'skew', 'opacity', 'blur', 'tracking', 'bend', 'along', 'mix', 'fx', 'trimStart', 'trimEnd', 'trimShift']
export type CamProp = 'x' | 'y' | 'z' | 'zoom' | 'rotation' | 'shake' | 'dof' | 'focus'
export const CAM_PROPS: CamProp[] = ['x', 'y', 'z', 'zoom', 'rotation', 'shake', 'dof', 'focus']

/** Keyframe time is in seconds from the start of the layer. The easing shapes the segment that follows. */
export interface Keyframe { t: number; v: number; ease: string }

export type Unit = 'char' | 'word' | 'line' | 'layer'
export type Order = 'forward' | 'reverse' | 'center' | 'random'

/** Hidden state of a hand-made entrance or exit. x and y are in pixels. */
export interface FromState { x: number; y: number; scale: number; rotation: number; opacity: number; blur: number; clip: boolean }
export interface AnimSpec {
  /** Seconds before it starts; for an exit, seconds that it ends before the layer. */
  delay?: number
  preset: string; duration: number; stagger: number; unit: Unit; order: Order; ease: string
  /** How far the preset moves, turns and scales. 1 is the original. */
  amount: number
  /** Only for the preset "custom". */
  from: FromState | null
}
export interface LoopSpec { preset: string; speed: number; amount: number; stagger: number; unit: Unit; color: string }

/** A further motion on top of in, loop and out. */
export type Extra = { phase: 'in' | 'out'; spec: AnimSpec } | { phase: 'loop'; spec: LoopSpec }

/** Motion written as code. See script.ts for the language. */
export interface CodeSpec {
  name: string
  source: string
  unit: Unit
  /** Settings of the code (its "param" lines) that differ from their defaults. */
  values: Record<string, number>
  /** Seconds that had passed at the start of the layer. Not 0 only for the second half of a split layer. */
  offset: number
}

/** Solid sides behind the letters, `size` pixels long in the direction `angle`. */
export interface Depth { size: number; angle: number; color: string }
/** Two colored doubles that slip out to both sides. With jitter they jump. */
export interface Split { size: number; angle: number; a: string; b: string; jitter: number }
/** Repeats the layer. Copy k is moved, turned and scaled k times, and shows the state of k delays ago. */
export interface Copies {
  count: number; x: number; y: number; rotation: number; radius: number; scale: number
  /** Opacity of each copy compared to the one before. */
  fade: number
  delay: number
  /** Color of the last copy. Those between are blends. Null keeps the color. */
  color: string | null
  outline: boolean
}
/** Drawn behind or over text. `size` is a share of the font size: the height of a highlight, otherwise the thickness of the line. */
export interface Mark {
  kind: 'highlight' | 'box' | 'underline' | 'strike' | 'circle'
  color: string; size: number; pad: number; radius: number
  /** Seconds that the mark takes to draw itself, and seconds before it starts. */
  grow: number; delay: number
  /** Only the accent words. */
  words: boolean
}
/** Fills {n} in the text with a running number. */
export interface Counter { from: number; to: number; delay: number; duration: number; ease: string; decimals: number; format: 'plain' | 'comma' | 'clock' }
export interface Pattern { kind: 'dots' | 'grid' | 'stripes' | 'checker' | 'rays' | 'glow'; color: string; opacity: number; size: number; speed: number; angle: number }
/** From `at` seconds on, music with this tempo and time signature. */
export interface TempoPart {
  at: number; bpm: number
  /** Time signature: `beats` over `unit`. */
  beats: number; unit: number
  /** Steps per beat: 0 only bars, 1 beats, 2 halves, 3 triplets, 4 quarters and so on. */
  div: number
  swing: number
  /** One 0 or 1 for every step of a bar, or null for all steps. */
  hits: string | null
}
export interface Tempo { snap: boolean; parts: TempoPart[] }
export interface Look { grain: number; vignette: number; scanlines: number }

/** A color between the first and the last of a gradient. `at` is its place, 0..1. */
export interface Stop { at: number; color: string }
export type GradientKind = 'linear' | 'radial' | 'conic'
export interface Paint { color: string; color2: string | null; angle: number; mid?: Stop[]; kind?: GradientKind }
/** A letter that was changed by hand. x and y are in pixels. */
export interface Bit { x: number; y: number; rotation: number; scale: number; opacity: number; color: string | null; font: string | null }
/** A point of a drawing, with its handles measured from the point. A handle of 0 makes a corner. */
export interface PathNode { x: number; y: number; ix: number; iy: number; ox: number; oy: number }

interface LayerBase {
  id: string
  name: string
  /** Layers with the same row share one line of the timeline (used for lyrics). */
  row: string
  start: number
  end: number
  visible: boolean
  locked: boolean
  /** Stays in place on the screen when the camera moves. */
  pinned: boolean
  props: Record<AnimProp, number>
  /** Keyframes, by property or by path (see paths.ts). */
  tracks: Partial<Record<string, Keyframe[]>>
  in: AnimSpec | null
  loop: LoopSpec | null
  out: AnimSpec | null
  more: Extra[]
  code: CodeSpec | null
  blend: GlobalCompositeOperation
  shadow: { color: string; blur: number; x: number; y: number } | null
  depth: Depth | null
  split: Split | null
  copies: Copies | null
  /** Shows the layer only inside (or outside) the layers of another row, which are not drawn themselves. */
  mask: { row: string; invert: boolean } | null
  /** Pictures per second of the motion of this layer, or 0 for smooth. */
  choppy: number
  /** Color that the property "mix" leads to. */
  tint: string
}

/** Line that the text follows. Every kind keeps its own measures, so switching back and forth loses nothing. */
export interface TextPath {
  kind: 'arc' | 'circle' | 'wave' | 'free' | 'drawn'
  /** The drawing that was taken over, in pixels. */
  nodes?: PathNode[]
  radius: number
  /** Circle only: the text runs along the bottom, facing the center. */
  inside: boolean
  height: number
  length: number
  /** Distance between the line and the text, in pixels. Upwards from the line. */
  lift: number
  /** Free curve: start, two handles, end. */
  points: [[number, number], [number, number], [number, number], [number, number]]
}

export interface TextLayer extends LayerBase {
  type: 'text'
  text: string
  font: string
  size: number
  weight: number
  italic: boolean
  align: 'left' | 'center' | 'right'
  lineHeight: number
  fill: Paint | null
  stroke: string
  strokeWidth: number
  /** Color of the words between *asterisks*, or null to show asterisks as they are. */
  accent: string | null
  /** The curve the text follows, or null for straight lines. */
  path: TextPath | null
  mark: Mark | null
  counter: Counter | null
  letters: 'as' | 'upper' | 'lower'
  bits: Record<number, Bit>
}
export type ShapeKind = 'rect' | 'ellipse' | 'triangle' | 'star' | 'polygon' | 'line' | 'arrow' | 'heart' | 'cross' | 'bubble' | 'path'
export interface ShapeLayer extends LayerBase {
  type: 'shape'
  shape: ShapeKind
  w: number
  h: number
  radius: number
  points: number
  /** Only for the shape "path": points in shares of w and h around the center. */
  nodes: PathNode[]
  closed: boolean
  fill: Paint | null
  stroke: string
  strokeWidth: number
  /** Dashed outline: length of a dash (0 for a full line), of a gap, and pixels per second that the dashes travel. */
  dash: number
  gap: number
  march: number
  round: boolean
}
/** Shares of the picture that are cut off at its edges, 0..1. */
export interface Crop { l: number; t: number; r: number; b: number }
/** Color correction. 1 is normal for the first three, 0 for the others. */
export interface Adjust { brightness: number; contrast: number; saturation: number; hue: number; sepia: number }
interface Picture extends LayerBase { asset: string; w: number; h: number; radius: number; crop: Crop | null; adjust: Adjust | null }
export interface ImageLayer extends Picture { type: 'image' }
/** A piece of a video, or of a sound. */
export interface VideoLayer extends Picture {
  type: 'video'
  /** Length of the whole file in seconds. */
  length: number
  /** Second of the file where the used part begins, also when it plays backwards. */
  trim: number
  /** 0 holds the picture at `trim`. */
  speed: number
  reverse: boolean
  volume: number
  muted: boolean
  fadeIn: number
  fadeOut: number
  /** Voices and music keep their pitch at another speed. */
  keepPitch: boolean
  /** Only heard, not seen. */
  soundOnly: boolean
}
export type Layer = TextLayer | ShapeLayer | ImageLayer | VideoLayer

/** `data` is a data URL, so a project file is self-contained. Videos are too large for that: there it is the key under which the file is kept (see video.ts and pack.ts). */
export interface Asset { name: string; kind: 'image' | 'audio' | 'font' | 'video'; data: string; /** Only for videos: bytes, type, and what is in it. */ size?: number; type?: string; length?: number; w?: number; h?: number; sound?: boolean }

export interface AudioTrack { asset: string; start: number; trim: number; volume: number; fadeOut: number }

export interface Camera { props: Record<CamProp, number>; tracks: Partial<Record<CamProp, Keyframe[]>> }

export interface Project {
  version: 1
  name: string
  width: number
  height: number
  fps: number
  duration: number
  background: { type: 'solid' | 'gradient' | 'transparent'; color: string; color2: string; angle: number; pattern: Pattern | null; mid?: Stop[]; kind?: GradientKind }
  /** Keyframes of the background and the finish, by path. */
  tracks: Partial<Record<string, Keyframe[]>>
  look: Look
  /** Drawing order: the last layer is on top. */
  layers: Layer[]
  camera: Camera
  audio: AudioTrack | null
  markers: number[]
  tempo: Tempo | null
  assets: Record<string, Asset>
}
