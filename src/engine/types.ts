export type AnimProp = 'x' | 'y' | 'z' | 'scale' | 'sx' | 'sy' | 'rotation' | 'skew' | 'opacity' | 'blur' | 'tracking' | 'bend' | 'along'
export const ANIM_PROPS: AnimProp[] = ['x', 'y', 'z', 'scale', 'sx', 'sy', 'rotation', 'skew', 'opacity', 'blur', 'tracking', 'bend', 'along']
export type CamProp = 'x' | 'y' | 'z' | 'zoom' | 'rotation' | 'shake' | 'dof' | 'focus'
export const CAM_PROPS: CamProp[] = ['x', 'y', 'z', 'zoom', 'rotation', 'shake', 'dof', 'focus']

/** Keyframe time is in seconds from the start of the layer. The easing shapes the segment that follows. */
export interface Keyframe { t: number; v: number; ease: string }

export type Unit = 'char' | 'word' | 'line' | 'layer'
export type Order = 'forward' | 'reverse' | 'center' | 'random'

/** Hidden state of a hand-made entrance or exit. x and y are in pixels. */
export interface FromState { x: number; y: number; scale: number; rotation: number; opacity: number; blur: number; clip: boolean }
export interface AnimSpec {
  preset: string; duration: number; stagger: number; unit: Unit; order: Order; ease: string
  /** How far the preset moves, turns and scales. 1 is the original. */
  amount: number
  /** Only for the preset "custom". */
  from: FromState | null
}
export interface LoopSpec { preset: string; speed: number; amount: number; stagger: number; unit: Unit; color: string }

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

export interface Paint { color: string; color2: string | null; angle: number }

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
  tracks: Partial<Record<AnimProp, Keyframe[]>>
  in: AnimSpec | null
  loop: LoopSpec | null
  out: AnimSpec | null
  code: CodeSpec | null
  blend: GlobalCompositeOperation
  shadow: { color: string; blur: number; x: number; y: number } | null
}

/** Line that the text follows. Every kind keeps its own measures, so switching back and forth loses nothing. */
export interface TextPath {
  kind: 'arc' | 'circle' | 'wave' | 'free'
  radius: number
  /** Circle only: the text runs along the bottom, facing the center. */
  inside: boolean
  height: number
  length: number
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
}
export type ShapeKind = 'rect' | 'ellipse' | 'triangle' | 'star' | 'polygon' | 'line'
export interface ShapeLayer extends LayerBase {
  type: 'shape'
  shape: ShapeKind
  w: number
  h: number
  radius: number
  points: number
  fill: Paint | null
  stroke: string
  strokeWidth: number
}
export interface ImageLayer extends LayerBase { type: 'image'; asset: string; w: number; h: number }
export type Layer = TextLayer | ShapeLayer | ImageLayer

/** `data` is a data URL, so a project file is self-contained. */
export interface Asset { name: string; kind: 'image' | 'audio' | 'font'; data: string }

export interface AudioTrack { asset: string; start: number; trim: number; volume: number; fadeOut: number }

export interface Camera { props: Record<CamProp, number>; tracks: Partial<Record<CamProp, Keyframe[]>> }

export interface Project {
  version: 1
  name: string
  width: number
  height: number
  fps: number
  duration: number
  background: { type: 'solid' | 'gradient' | 'transparent'; color: string; color2: string; angle: number }
  /** Drawing order: the last layer is on top. */
  layers: Layer[]
  camera: Camera
  audio: AudioTrack | null
  markers: number[]
  assets: Record<string, Asset>
}
