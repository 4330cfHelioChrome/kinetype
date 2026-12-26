// @ts-expect-error The program itself has no Node types.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseEase } from '../src/engine/easing'
import { compile, FUNC_HELP, INPUTS, OUTPUTS, ScriptError } from '../src/engine/script'

const html = readFileSync('public/guide.html', 'utf8')
const plain = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
describe('guide', () => {
  it('has only links and pictures that lead somewhere', () => {
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) expect(html, id).toContain(`id="${id}"`)
    for (const [, f] of html.matchAll(/src="([^"]+)"/g)) expect(existsSync(`public/${f}`), f).toBe(true)
  })
  it('shows code that works', () => {
    const blocks = [...html.matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map((m) => plain(m[1]).split('\n').filter((l) => !l.includes('not allowed')).join('\n'))
    expect(blocks.length).toBeGreaterThan(6)
    for (const b of blocks) expect(compile(b), b).not.toBeInstanceOf(ScriptError)
  })
  it('lists the whole language', () => {
    for (const [k] of [...INPUTS, ...OUTPUTS, ...FUNC_HELP]) expect(plain(html), k).toContain(k)
  })
  it('names easings that exist', () => {
    for (const e of ['power', 'expo', 'back', 'elastic', 'bounce', 'steps', 'bezier', 'linear', 'hold']) expect(parseEase(e).family).toBe(e)
  })
})
