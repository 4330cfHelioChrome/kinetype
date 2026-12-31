/** A few large values kept in the browser: the last project and the fonts of the workspace. */
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('kinetype', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
const tx = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await open()
  try { return await new Promise<T>((ok, no) => { const r = fn(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) } finally { d.close() }
}
export const dbGet = <T,>(key: string) => tx<T | undefined>('readonly', (s) => s.get(key))
export const dbPut = (key: string, value: unknown) => tx('readwrite', (s) => s.put(value, key))
export const dbDrop = (key: string) => tx('readwrite', (s) => s.delete(key))
export const dbKeys = () => tx('readonly', (s) => s.getAllKeys())
export const dbHas = async (key: string) => (await tx('readonly', (s) => s.getKey(key))) !== undefined
