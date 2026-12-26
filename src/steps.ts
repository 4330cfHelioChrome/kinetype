import { useSyncExternalStore } from 'react'

/** The first steps of a new user, and which of them were done. Kept in this browser. */
export const STEPS = ['start', 'words', 'motion', 'watch', 'export'] as const
export type StepId = (typeof STEPS)[number]
const KEY = 'kinetype-steps', subs = new Set<() => void>()
let state: { on: boolean; done: StepId[] } = { on: true, done: [] }
try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s && Array.isArray(s.done)) state = { on: !!s.on, done: STEPS.filter((x) => s.done.includes(x)) } } catch { /* Without storage the steps start anew each time. */ }
const set = (s: typeof state) => { state = s; try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* see above */ } subs.forEach((f) => f()) }
export const useSteps = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)
export const didStep = (id: StepId) => { if (state.on && !state.done.includes(id)) set({ ...state, done: [...state.done, id] }) }
export const hideSteps = () => set({ ...state, on: false })
export const showSteps = () => set({ on: true, done: [] })
