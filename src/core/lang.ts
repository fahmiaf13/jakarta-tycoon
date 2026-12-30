import { ID } from './id'

export type Lang = 'en' | 'id'
let cur: Lang = 'en'
export const lang = () => cur
export const setLang = (l: Lang) => { cur = l }
/** English strings that had no translation when they were needed; read by the checks. */
export const missing = new Set<string>()
const SEP = '\u0001', INNER = '\u0002'
/** A message with values to fill in, which may be messages themselves, kept as plain text so the simulation can store and compare it. A value starting with # is a whole number. */
export const msg = (s: string, ...a: (string | number)[]) => [s, ...a.map((v) => (typeof v === 'string' ? v.replaceAll(SEP, INNER) : v))].join(SEP)
export const number = (n: number, digits = 0) => n.toLocaleString(cur === 'id' ? 'id' : 'en', { minimumFractionDigits: digits, maximumFractionDigits: digits })
/** Text in the player's language. English is the key; {0}, {1}… take the values. */
export function t(s: string, ...a: (string | number)[]): string {
  const p = s.split(SEP), v = [...p.slice(1), ...a.map(String)]; let o = p[0]
  if (cur === 'id') { const q = ID[o]; if (q !== undefined) o = q; else if (o) missing.add(o) }
  return v.length ? o.replace(/\{(\d)\}/g, (_, i: string) => { const x = v[+i] ?? ''; return x.includes(INNER) ? t(x.replaceAll(INNER, SEP)) : x[0] === '#' ? number(+x.slice(1)) : (cur === 'id' && ID[x]) || x }) : o
}
