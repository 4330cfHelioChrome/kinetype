import { desktop, type FfFormat } from '../desktop'
import type { Project } from '../engine/types'
import { abortCheck, frameCount, frameSource, mixAudio, prepare, wav, type Job, type RenderOptions } from './frames'

export const EXT: Record<FfFormat, string> = { mp4: 'mp4', prores: 'mov', webm: 'webm', png: 'png' }

/** Renders through FFmpeg. Give a file, or a folder and a name. Returns the path that was written. */
export async function encodeNative(p: Project, format: FfFormat, o: RenderOptions, to: { file?: string; folder?: string; sub?: string; name: string }, job: Job): Promise<string> {
  if (!desktop) throw new Error('This format needs the desktop edition.')
  await prepare(p)
  const alpha = format !== 'mp4' && p.background.type === 'transparent'
  const src = frameSource(p, o, !alpha), sound = format === 'png' ? null : await mixAudio(p, job.signal)
  const id = await desktop.start({
    format, alpha, width: src.width, height: src.height, fps: o.fps, file: to.file ?? null, folder: to.folder ?? null, sub: to.sub, name: to.name, wav: sound && wav(sound),
  })
  try {
    const n = frameCount(p, o.fps)
    for (let i = 0; i < n; i++) {
      abortCheck(job.signal)
      await src.draw(i)
      await desktop.frame(id, src.ctx.getImageData(0, 0, src.width, src.height).data.buffer as ArrayBuffer)
      job.progress((i + 1) / n)
    }
    return await desktop.finish(id)
  } catch (e) {
    await desktop.cancel(id)
    throw e
  } finally { src.close() }
}
