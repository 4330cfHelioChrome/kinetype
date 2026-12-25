import type { Project } from './types'

/** RFC 4180: quoted fields may hold commas, line breaks and doubled quotes. The first row holds the column names. */
export function parseCsv(src: string): Record<string, string>[] {
  const rows: string[][] = [[]]
  let field = '', quoted = false
  const s = src.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  const end = () => { rows[rows.length - 1].push(field); field = '' }
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (s[i + 1] === '"') { field += '"'; i++ } else quoted = false
    } else if (c === '"' && !field) quoted = true
    else if (c === ',') end()
    else if (c === '\n') { end(); rows.push([]) }
    else field += c
  }
  end()
  const [head, ...body] = rows.filter((r) => r.some((f) => f.trim()))
  if (!head) return []
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])))
}

/** Replaces {{column}} in every text layer. Unknown names stay as they are. */
export function fillTemplate(p: Project, row: Record<string, string>): Project {
  return { ...p, layers: p.layers.map((l) => (l.type === 'text' ? { ...l, text: l.text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (m, k: string) => (Object.hasOwn(row, k) ? row[k] : m)) } : l)) }
}

export function placeholders(p: Project): string[] {
  return [...new Set(p.layers.flatMap((l) => (l.type === 'text' ? [...l.text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1]) : [])))]
}
