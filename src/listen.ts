import { useSyncExternalStore } from 'react'
import { desktop, type ListenState } from './desktop'
import type { Phrase } from './engine/listen'
import { audioBuffer } from './media'

// Reads the words in the music. The desktop shell does the work (electron/listen); the results stay here until the program ends.
const heard = new Map<string, Phrase[]>()
let running: { asset: string; language: string; done: Promise<Phrase[]> } | null = null

export const wordsOf = (asset: string) => heard.get(asset)
/** Starts, or gives the work that is already going on for the same music. */
export function hear(asset: string, language = 'auto', again = false): Promise<Phrase[]> {
  const known = heard.get(asset)
  if (known && !again) return Promise.resolve(known)
  if (running) { if (running.asset === asset && running.language === language) return running.done; throw new Error('Kinetype is still listening to other music. Wait for it, or stop it with cancel.') }
  const b = audioBuffer(asset)
  if (!b) throw new Error('The music is not loaded yet. Try again in a moment.')
  if (b.duration > 1200) throw new Error('The music is longer than 20 minutes. Use a shorter file.')
  const done = desktop!.listen(Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i)), b.sampleRate, language).then((r) => { heard.set(asset, r); return r }).finally(() => { running = null; void refreshListening() })
  running = { asset, language, done }
  done.catch(() => {})
  return done
}
export const isHearing = () => !!running

let state: ListenState | null = null
const subs = new Set<() => void>()
export const useListening = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)
export async function refreshListening() { if (desktop) { state = await desktop.listenState(); subs.forEach((f) => f()) } }
export const STEPS: Record<string, string> = { ask: 'Waiting for the answer of the user in the window of Kinetype', download: 'Downloading what is needed, only this once', unpack: 'Unpacking', voice: 'Separating the voice from the instruments', listen: 'Reading the words' }
