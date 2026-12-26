import { rand } from './presets'
import type { Pattern, Project } from './types'

type C2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const DEG = Math.PI / 180
export const PATTERN: Pattern = { kind: 'dots', color: '#ffffff', opacity: 0.12, size: 80, speed: 40, angle: 30 }

/** Moving pattern on the background. It repeats, so it can run for any time. */
export function drawPattern(ctx: C2D, q: Pattern, W: number, H: number, time: number) {
  const size = Math.max(8, q.size), R = Math.hypot(W, H) / 2 + size * 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, W, H)
  ctx.clip()
  ctx.globalAlpha = Math.min(1, Math.max(0, q.opacity))
  ctx.fillStyle = ctx.strokeStyle = q.color
  ctx.translate(W / 2, H / 2)
  if (q.kind === 'glow') {
    // Three soft lights on slow, different orbits.
    for (let i = 0; i < 3; i++) {
      const a = (time * q.speed * (i % 2 ? -0.7 : 1) + i * 120 + q.angle) * DEG, x = Math.cos(a) * W * 0.3, y = Math.sin(a * 1.3) * H * 0.3, r = Math.max(W, H) * 0.45 * Math.max(0.1, size / 80)
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, q.color)
      g.addColorStop(1, `${q.color.slice(0, 7)}00`)
      ctx.fillStyle = g
      ctx.fillRect(-W / 2, -H / 2, W, H)
    }
  } else if (q.kind === 'rays') {
    const n = Math.max(3, Math.min(90, Math.round(960 / size))), step = (Math.PI * 2) / n
    ctx.rotate((q.angle + time * q.speed * 0.25) * DEG)
    ctx.beginPath()
    for (let i = 0; i < n; i++) { ctx.moveTo(0, 0); ctx.arc(0, 0, R * 1.2, i * step, (i + 0.5) * step) }
    ctx.fill()
  } else {
    ctx.rotate(q.angle * DEG)
    const move = (((time * q.speed) % (size * 2)) + size * 2) % (size * 2), n = Math.min(300, Math.ceil(R / size) + 2)
    ctx.translate(move, 0)
    ctx.beginPath()
    if (q.kind === 'stripes') for (let i = -n - 2; i <= n; i += 2) ctx.rect(i * size, -R, size, R * 2)
    else if (q.kind === 'grid') {
      ctx.lineWidth = Math.max(1, size * 0.03)
      for (let i = -n - 2; i <= n; i++) { ctx.moveTo(i * size, -R); ctx.lineTo(i * size, R); ctx.moveTo(-R - size * 2, i * size); ctx.lineTo(R, i * size) }
      ctx.stroke()
      ctx.beginPath()
    } else for (let i = -n - 2; i <= n; i++) for (let j = -n; j <= n; j++) {
      if (q.kind === 'checker') { if ((i + j) % 2 === 0) ctx.rect(i * size, j * size, size, size) }
      else { const x = (i + (j % 2 ? 0.5 : 0)) * size, y = j * size; ctx.moveTo(x + size * 0.12, y); ctx.arc(x, y, size * 0.12, 0, Math.PI * 2) }
    }
    ctx.fill()
  }
  ctx.restore()
}

let noise: OffscreenCanvas | null = null
function noiseTile() {
  if (noise) return noise
  noise = new OffscreenCanvas(256, 256)
  const c = noise.getContext('2d')!, d = c.createImageData(256, 256)
  let s = 1
  for (let i = 0; i < d.data.length; i += 4) {
    s = (s * 48271) % 2147483647
    const v = s % 2 ? 255 : 0
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v
    d.data[i + 3] = (s >> 8) % 256
  }
  c.putImageData(d, 0, 0)
  return noise
}

/** Finish over the whole picture. Transparent parts stay transparent. */
export function drawLook(ctx: C2D, p: Project, time: number, px: number) {
  const { grain, vignette, scanlines } = p.look, W = p.width, H = p.height
  if (grain <= 0 && vignette <= 0 && scanlines <= 0) return
  ctx.save()
  ctx.setTransform(px, 0, 0, px, 0, 0)
  ctx.globalCompositeOperation = 'source-atop'
  if (vignette > 0) {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(1, `rgba(0,0,0,${Math.min(1, vignette)})`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
  if (scanlines > 0) {
    ctx.fillStyle = `rgba(0,0,0,${Math.min(1, scanlines)})`
    const step = Math.max(3, H / 270)
    ctx.beginPath()
    for (let y = 0; y < H; y += step) ctx.rect(0, y, W, step / 2)
    ctx.fill()
  }
  if (grain > 0) {
    // Film changes its grain 24 times a second. The size follows the project, so a 4K export looks like the preview.
    const f = Math.floor(time * 24 + 1e-6), k = Math.max(1, H / 1080), pat = ctx.createPattern(noiseTile(), 'repeat')!
    ctx.globalAlpha = Math.min(1, grain) * 0.5
    ctx.translate(-Math.floor(rand(f, 1) * 256) * k, -Math.floor(rand(f, 2) * 256) * k)
    ctx.scale(k, k)
    ctx.fillStyle = pat
    ctx.fillRect(0, 0, W / k + 256, H / k + 256)
  }
  ctx.restore()
}
