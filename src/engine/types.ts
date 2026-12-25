export type AnimProp = 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'blur' | 'tracking'
export const ANIM_PROPS: AnimProp[] = ['x', 'y', 'scale', 'rotation', 'opacity', 'blur', 'tracking']

/** Keyframe time is in seconds from the start of the layer. The easing shapes the segment that follows. */
export interface Keyframe { t: number; v: number; ease: string }

export type Unit = 'char' | 'word' | 'line' | 'layer'
export type Order = 'forward' | 'reverse' | 'center' | 'random'

export interface AnimSpec { preset: string; duration: number; stagger: number; unit: Unit; order: Order; ease: string }
export interface LoopSpec { preset: string; speed: number; amount: number; stagger: number; unit: Unit; color: string }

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
  props: Record<AnimProp, number>
  tracks: Partial<Record<AnimProp, Keyframe[]>>
  in: AnimSpec | null
  loop: LoopSpec | null
  out: AnimSpec | null
  blend: GlobalCompositeOperation
  shadow: { color: string; blur: number; x: number; y: number } | null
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
  audio: AudioTrack | null
  markers: number[]
  assets: Record<string, Asset>
}
