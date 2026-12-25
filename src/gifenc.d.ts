declare module 'gifenc' {
  type Palette = number[][]
  export function GIFEncoder(): { writeFrame(index: Uint8Array, w: number, h: number, o: { palette: Palette; delay: number; repeat?: number }): void; finish(): void; bytes(): Uint8Array<ArrayBuffer> }
  export function quantize(rgba: Uint8ClampedArray, max: number, o?: { format?: string }): Palette
  export function applyPalette(rgba: Uint8ClampedArray, p: Palette, format?: string): Uint8Array
}
