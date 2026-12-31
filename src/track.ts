import type { AudioTrack, Project } from './engine/types'
import { heardClips } from './export/clips'
import { mixAudio } from './export/frames'
import { audioBuffer, loadAssets, putAudio } from './media'

/** What there is to listen to: the music of the project, or the sound of its clips when it has none. */
export function trackOf(p: Project): AudioTrack | null {
  if (p.audio) return p.audio
  const heard = heardClips(p)
  if (!heard.length) return null
  // The name changes with the sound and with nothing else, so results stay valid while texts are added.
  const what = JSON.stringify([p.duration, heard.map((l) => [l.asset, l.start, l.end, l.trim, l.speed, l.reverse, l.volume, l.fadeIn, l.fadeOut, l.tracks.volume])])
  return { asset: `clips:${what}`, start: 0, trim: 0, volume: 1, fadeOut: 0 }
}
let last = ''
/** Makes the sound of the track ready, see audioBuffer and audioMono. */
export async function loadTrack(p: Project) {
  await loadAssets(p)
  const t = trackOf(p)
  if (!t || p.audio || audioBuffer(t.asset)) return
  const mix = await mixAudio(p)
  if (!mix) throw new Error('The sound of the clips could not be read.')
  if (last) putAudio(last, null)
  putAudio(last = t.asset, mix)
}
