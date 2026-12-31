import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyProject, makeText } from '../src/engine/project'
import { peekTime } from '../src/engine/peek'

const F = createRequire(import.meta.url)('../electron/folder.cjs'), P = createRequire(import.meta.url)('../electron/pack.cjs')
let root = ''
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kinetype-'))
  mkdirSync(join(root, 'Clips/Old'), { recursive: true })
  for (const f of ['Intro.kinetype', 'notes.txt', '.hidden.kinetype', 'Clips/Beat drop.kinetype', 'Clips/Old/Beat one.kinetype']) writeFileSync(join(root, f), f)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
const names = (l) => l.map((e) => e.name).sort()

describe('library folder', () => {
  it('lists projects and folders only', () => {
    const l = F.list(root, '')
    expect(names(l)).toEqual(['Clips', 'Intro'])
    expect(l.find((e) => e.folder)).toMatchObject({ rel: 'Clips', projects: 1, folders: 1 })
    expect(F.list(root, 'Clips/Old')[0]).toMatchObject({ rel: 'Clips/Old/Beat one.kinetype', in: 'Clips/Old', folder: false })
  })
  it('searches folders inside too', () => {
    expect(names(F.search(root, '', 'beat'))).toEqual(['Beat drop', 'Beat one'])
    expect(names(F.search(root, '', 'BEAT one'))).toEqual(['Beat one'])
    expect(F.search(root, '', 'kinetype')).toEqual([])
    expect(F.search(root, '', ' ')).toEqual([])
    expect(F.folders(root)).toEqual(['Clips', 'Clips/Old'])
    expect(F.projects(root, 'Clips')).toEqual(['Clips/Beat drop.kinetype', 'Clips/Old/Beat one.kinetype'])
  })
  it('never leaves the library', () => {
    for (const bad of ['..', '../x', 'Clips/../../x', '/etc', 'a\0b']) expect(() => F.inside(root, bad), bad).toThrow()
    expect(F.inside(root, '..name')).toBe(join(root, '..name'))
    expect(() => F.item(root, '')).toThrow()
    expect(() => F.move(root, 'Intro.kinetype', '..')).toThrow()
    for (const bad of ['', 'a/b', '..', '.x', 'con', 'a:b', 'x.']) expect(() => F.plainName(bad), bad).toThrow()
  })
  it('renames, copies and moves without overwriting', () => {
    expect(F.copy(root, 'Intro.kinetype').to).toBe(join(root, 'Intro copy.kinetype'))
    expect(F.copy(root, 'Intro.kinetype').to).toBe(join(root, 'Intro copy 2.kinetype'))
    expect(() => F.rename(root, 'Intro.kinetype', 'Intro copy')).toThrow(/already/)
    F.rename(root, 'Intro.kinetype', 'Opening 1.5')
    expect(readFileSync(join(root, 'Opening 1.5.kinetype'), 'utf8')).toBe('Intro.kinetype')
    F.move(root, 'Opening 1.5.kinetype', 'Clips')
    expect(names(F.list(root, 'Clips'))).toEqual(['Beat drop', 'Old', 'Opening 1.5'])
    writeFileSync(join(root, 'Beat drop.kinetype'), 'new')
    expect(() => F.move(root, 'Beat drop.kinetype', 'Clips')).toThrow(/already/)
    expect(() => F.move(root, 'Clips', 'Clips/Old')).toThrow(/itself/)
    expect(F.mkdir(root, 'Clips', 'New')).toBe('Clips/New')
    expect(() => F.mkdir(root, 'Clips', 'New')).toThrow(/already/)
  })
  it('keeps the look in the folder', () => {
    F.setLook(root, 'Clips', { color: '#ff8800', icon: 'star', evil: 1 }, 'data:image/png;base64,AAAA')
    expect(F.list(root, '').find((e) => e.folder).look).toEqual({ color: '#ff8800', icon: 'star', picture: 'data:image/png;base64,AAAA' })
    expect(() => F.setLook(root, 'Clips', {}, 'data:text/html;base64,AAAA')).toThrow()
    F.setLook(root, 'Clips', {}, null)
    expect(readdirSync(join(root, 'Clips')).filter((n) => n.startsWith('.'))).toEqual([])
  })
  it('writes whole files', async () => {
    await P.write(join(root, 'Intro.kinetype'), 'new')
    expect(readFileSync(join(root, 'Intro.kinetype'), 'utf8')).toBe('new')
    expect(readdirSync(root).filter((n) => n.endsWith('.part'))).toEqual([])
    await expect(P.write(join(root, 'none/x.kinetype'), 'x')).rejects.toThrow()
  })
})
describe('picture of a project', () => {
  it('takes a moment when most layers are there', () => {
    const l = (start, end) => makeText('a', { start, end })
    expect(peekTime(emptyProject())).toBe(0)
    const t = peekTime(emptyProject({ duration: 10, layers: [l(0, 4), l(2, 8), l(3, 5)] }))
    expect(t).toBeGreaterThan(3)
    expect(t).toBeLessThan(4)
  })
})
