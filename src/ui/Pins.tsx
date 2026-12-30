'use no memo' // the compiler would keep t('…') results after the language changes; see core/lang.ts
import { useEffect, useRef, type CSSProperties } from 'react'
import { Frown, Meh, Smile, X } from 'lucide-react'
import type { Engine } from '../engine'
import { t } from '../core/lang'
import { DEFS } from '../world/catalog'
import { KINDS } from '../sim/desk'
import { ReportCard, SiteCard, WorkCard } from './Cards'
import { Emblem } from './Emblem'
import { REPORT_LOOK, SITE_LOOK, WORK_LOOK, type Look } from './looks'
import { useUI, type Snapshot } from './store'
import { pct } from './format'

interface Pin { key: string; x: number; z: number; look?: Look; label: string; need?: boolean; sev?: number; prog?: number; happy?: number; name?: string; click: () => void }
const CARD = 300, SIDE = 344
/** Everything waiting for the governor, standing where it is in the city. With the Kelurahan panel open, the mood of every kelurahan instead. */
export function Pins({ g, s }: { g: Engine; s: Snapshot }) {
  const tab = useUI((u) => u.tab), pin = useUI((u) => u.pin), hot = useUI((u) => u.hot), shown = useUI((u) => u.pins), set = useUI((u) => u.set), els = useRef(new Map<string, HTMLElement>()), card = useRef<HTMLDivElement>(null)
  const pick = (key: string, route?: number) => { const open = pin !== key; set({ pin: open ? key : '' }); if (route !== undefined && open !== (s.route === route)) g.showRoute(route, false) }
  const L: Pin[] = !shown ? [] : tab === 'wards' ? s.wards.map((w) => ({ key: 'k' + w.name, x: w.x, z: w.z, label: `${w.name}, ${pct(w.happy)}`, name: w.name, happy: w.happy, click: () => { set({ ward: w.name }); g.goto(w.x, w.z, 420) } })) : [
    ...s.desk.reports.flatMap((r) => (r.at ? [{ key: 'r' + r.id, x: r.at[0], z: r.at[1], look: REPORT_LOOK[r.kind], label: `${t(KINDS[r.kind].title)}, ${r.ward}`, sev: r.left ? 0 : r.sev, prog: r.left ? 1 - r.left / r.days : undefined, click: () => pick('r' + r.id) }] : [])),
    ...s.projects.map((p) => ({ key: 'w' + p.id, x: p.at[0], z: p.at[1], look: WORK_LOOK[p.kind], label: t(p.title), need: p.needed, prog: p.active ? 1 - p.left / p.days : undefined, click: () => pick('w' + p.id, p.id) })),
    ...s.sites.map((p) => ({ key: 's' + p.id, x: p.x, z: p.z, look: SITE_LOOK[p.def], label: `${t(DEFS[p.def].name)}, ${p.place}`, need: p.needed, click: () => pick('s' + p.id, p.id) })),
    ...s.rising.map((b) => ({ key: 'b' + b.id, x: b.x, z: b.z, look: SITE_LOOK[b.def], label: `${t(DEFS[b.def].name)}, ${b.place}`, prog: b.prog, click: () => { set({ pin: '' }); g.select(b.id) } })),
  ]
  const list = useRef(L), cur = useRef(pin), wide = tab !== ''; useEffect(() => { list.current = L; cur.current = pin })
  useEffect(() => {
    return g.eachFrame(() => {
      const at: [number, number][] = [], c = card.current; let seen = false
      for (const p of list.current) {
        const e = els.current.get(p.key); if (!e) continue; const q = g.screen(p.x, p.z); let [x, y] = q ?? [0, 0]; const out = !q || x < 20 || x > innerWidth - 20 || y < 100 || y > innerHeight - 4, edge = out && !!q && (p.need || p.sev === 3), off = out && !edge
        // what cannot wait stays in sight at the edge of the screen
        if (edge) { x = Math.max(28, Math.min(x, innerWidth - (wide ? SIDE + 12 : 28))); y = Math.max(108, Math.min(y, innerHeight - 74)) } e.toggleAttribute('data-edge', edge)
        // crests on the same spot stand side by side
        if (!off && p.look) for (let k = 0; k < 6 && at.some(([a, b]) => Math.abs(a - x) < 32 && Math.abs(b - y) < 30); k++) x += 34
        e.style.visibility = off ? 'hidden' : ''; if (off) continue; if (p.look) at.push([x, y]); e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
        if (c && p.key === cur.current) { seen = true; const h = c.offsetHeight, top = y - 52 - h; x = Math.max(12, Math.min(x - CARD / 2, innerWidth - CARD - (wide ? SIDE : 12))); y = top > 66 ? top : Math.min(y + 12, innerHeight - h - 12); c.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` }
      }
      if (c) c.style.visibility = seen ? '' : 'hidden'
    })
  }, [g, wide])
  const id = +pin.slice(1), r = pin[0] === 'r' && s.desk.reports.find((q) => q.id === id), w = pin[0] === 'w' && s.projects.find((q) => q.id === id), f = pin[0] === 's' && s.sites.find((q) => q.id === id), ok = L.some((p) => p.key === pin)
  return (
    <div className="pins">
      {L.map((p) => { const Face = (p.happy ?? 0) > 0.6 ? Smile : (p.happy ?? 0) > 0.42 ? Meh : Frown; return (
        <div key={p.key} ref={(e) => { if (e) els.current.set(p.key, e); else els.current.delete(p.key) }} style={{ visibility: 'hidden' }}>
          <button aria-label={p.label} aria-pressed={pin === p.key} data-need={p.need || undefined} data-sev={p.sev} data-hot={hot === p.key || undefined} className={p.look ? '' : 'mood ' + ((p.happy ?? 0) > 0.6 ? 'good' : (p.happy ?? 0) > 0.42 ? 'mid' : 'bad')} onClick={(e) => { if (p.look && e.currentTarget.parentElement?.hasAttribute('data-edge')) g.goto(p.x, p.z, 420); p.click() }}>
            {p.look ? <Emblem look={p.look} size={32} /> : <><Face size={17} /><b>{p.name}</b></>}{p.prog !== undefined && <u style={{ '--v': `${p.prog * 100}%` } as CSSProperties} />}{p.look && <span>{p.label}</span>}
          </button>
        </div>) })}
      {ok && (r || w || f) && <div ref={card} className="pop" style={{ width: CARD, visibility: 'hidden' }}><button className="icon" aria-label={t('Close')} onClick={() => set({ pin: '' })}><X size={14} /></button><ul className="reports">{r ? <ReportCard g={g} s={s} p={r} /> : w ? <WorkCard g={g} s={s} p={w} /> : f ? <SiteCard g={g} s={s} p={f} /> : null}</ul></div>}
    </div>
  )
}
