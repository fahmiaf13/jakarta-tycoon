'use no memo' // the compiler would keep t('…') results after the language changes; see core/lang.ts
import { useEffect, useRef, useState } from 'react'
import { FolderOpen, Trash2 } from 'lucide-react'
import type { Engine } from '../engine'
import type { Quality } from '../render/post'
import * as db from '../save/db'
import { useUI } from './store'
import { date, int, rp } from './format'
import { t, type Lang } from '../core/lang'
import { AREAS, REAL, type AreaId } from '../world/areas'

const slotName = (s: string) => (s.startsWith('auto-vote') ? t('Before the election') : s.startsWith('auto') ? t('Autosave') : t('Slot {0}', s.replace('slot-', '')))
const modeName = (m: string) => t(m === 'campaign' ? 'campaign' : 'sandbox')
function useSaves(v: unknown) { const [l, set] = useState<db.SaveMeta[]>([]), [k, bump] = useState(0); useEffect(() => { let on = true; void db.list().then((x) => { if (on) set(x) }); return () => { on = false } }, [k, v]); return [l, () => bump((n) => n + 1)] as const }

function Saves({ g, list, refresh }: { g: Engine; list: db.SaveMeta[]; refresh: () => void }) {
  const [sure, setSure] = useState('')
  if (!list.length) return <p className="dim">{t('No saved cities yet.')}</p>
  return <ul className="saves">{list.map((s) => <li key={s.slot}><button onClick={() => void g.loadGame(s.slot)}><b>{slotName(s.slot)}</b><span>{date(s.day)}</span><small>{AREAS[s.area].name}, {modeName(s.mode)}, {int(s.pop)} {t('residents')}{s.mode === 'campaign' && `, ${rp(s.money)}`}</small></button><button className="icon" aria-label={t('Delete {0}', slotName(s.slot))} onClick={() => { if (sure !== s.slot) { setSure(s.slot); return } setSure(''); void db.remove(s.slot).then(refresh) }}>{sure === s.slot ? t('Delete?') : <Trash2 size={15} />}</button></li>)}</ul>
}

function Settings({ g }: { g: Engine }) {
  const q = useUI((u) => u.quality), auto = useUI((u) => u.auto), edge = useUI((u) => u.edge), fps = useUI((u) => u.fps), set = useUI((u) => u.set)
  return (
    <div className="settings">
      <div className="chips" role="group" aria-label={t('Graphics quality')}>{(['low', 'medium', 'high', 'ultra'] as Quality[]).map((x) => <button key={x} aria-pressed={q === x} onClick={() => g.setQuality(x)}>{t(x)}</button>)}</div>
      <label className="check"><input type="checkbox" checked={auto} onChange={(e) => set({ auto: e.target.checked })} />{t('Lower quality automatically to keep the frame rate')}{fps > 0 && ` ${t('(now {0} fps)', fps)}`}</label>
      <label className="check"><input type="checkbox" checked={edge} onChange={(e) => set({ edge: e.target.checked })} />{t('Scroll when the pointer touches the screen edge')}</label>
    </div>
  )
}

const LEVELS = [['master', 'Overall'], ['music', 'Music'], ['city', 'City'], ['effects', 'Effects']] as const
function SoundSettings() {
  const v = useUI((u) => u.sound), set = useUI((u) => u.set)
  return (
    <div>
      {LEVELS.map(([k, n]) => <label key={k} className="row">{t(n)}<input type="range" min={0} max={1} step={0.05} value={v[k]} disabled={v.muted} onChange={(e) => set({ sound: { ...v, [k]: +e.target.value } })} /><b>{Math.round(v[k] * 100)}</b></label>)}
      <label className="check"><input type="checkbox" checked={v.muted} onChange={(e) => set({ sound: { ...v, muted: e.target.checked } })} />{t('Mute all sound')}</label>
    </div>
  )
}

const KEYS: [string, string][] = [['Drag', 'Move the map'], ['Right-drag', 'Rotate'], ['Wheel', 'Zoom to cursor'], ['W A S D', 'Move'], ['Q E', 'Turn 90°'], ['F1 to F4', 'Camera modes'], ['Double-click', 'Visit a building'], ['R', 'Rotate building'], ['B', 'Bulldoze'], ['Z', 'Undo'], ['Space, 1 2 3', 'Pause, speed'], ['P', 'Hide interface'], ['M', 'Mute']]

/** The area's own streets and rivers, drawn from the same map the game is built on. */
function Plan({ id }: { id: AreaId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { let on = true; void import('../world/maps').then(({ cityMap }) => {
    const m = cityMap(id), c = ref.current?.getContext('2d'); if (!on || !m || !c) return; const im = c.createImageData(128, 128)
    for (let i = 0; i < 128 * 128; i++) { const r = m.road[i], v = r === 3 || r === 5 ? [255, 190, 70] : r === 2 ? [196, 178, 140] : m.terrain[i] ? [74, 140, 178] : m.district[i] === 10 ? [58, 92, 62] : r ? [66, 74, 78] : [30, 37, 41]; im.data.set([v[0], v[1], v[2], 255], i * 4) }
    c.putImageData(im, 0, 0) }); return () => { on = false } }, [id])
  return <canvas ref={ref} width={128} height={128} aria-hidden="true" />
}
function Areas() {
  const area = useUI((u) => u.area), set = useUI((u) => u.set)
  return <div className="areas" role="group" aria-label={t('Area for a new city')}>
    {REAL.map((id) => <button key={id} aria-pressed={area === id} onClick={() => set({ area: id })}><Plan id={id} /><b>{AREAS[id].name}</b><small>{t(AREAS[id].blurb)}</small></button>)}
    <button className="old" aria-pressed={area === 'classic'} onClick={() => set({ area: 'classic' })}><b>{AREAS.classic.name}</b><small>{t(AREAS.classic.blurb)}</small></button>
  </div>
}

const LANGS: [Lang, string][] = [['id', 'Bahasa Indonesia'], ['en', 'English']]
function Language() {
  const l = useUI((u) => u.lang), set = useUI((u) => u.set)
  return <div className="chips" role="group" aria-label="Bahasa / Language">{LANGS.map(([k, n]) => <button key={k} lang={k} aria-pressed={l === k} onClick={() => set({ lang: k })}>{n}</button>)}</div>
}
/** Lets a player who skipped or finished the lessons see them again. */
function Lessons({ g, live }: { g: Engine; live?: boolean }) {
  const taught = useUI((u) => u.taught), set = useUI((u) => u.set)
  return live ? <button onClick={() => { set({ paused: false }); g.teach(0) }}>{t('Show the lessons again')}</button> : <label className="check"><input type="checkbox" checked={!taught} onChange={(e) => set({ taught: !e.target.checked })} />{t('Start the next campaign with lessons')}</label>
}

export function MainMenu({ g }: { g: Engine }) {
  const [saves, refresh] = useSaves(0), [view, setView] = useState<'home' | 'load' | 'settings'>('home'), last = saves[0], area = AREAS[useUI((u) => u.area)]; useUI((u) => u.lang)
  return (
    <main className="menu">
      <div className="title"><h1>Jakarta</h1><p>Metropolis Rising</p></div>
      {view === 'home' && <nav>
        {last && <button className="primary" onClick={() => void g.loadGame(last.slot)}><b>{t('Continue')}</b><small>{AREAS[last.area].name}, {modeName(last.mode)}, {date(last.day)}</small></button>}
        <Areas />
        <button className={last ? '' : 'primary'} onClick={() => void g.newGame('campaign')}><b>{t('The Great Jakarta Transformation')}</b><small>{t('Twelve missions in {0}', area.name)}</small></button>
        <button onClick={() => void g.newGame('sandbox')}><b>{t('Sandbox')}</b><small>{t('Unlimited money in {0}', area.name)}</small></button>
        <div className="pair"><button onClick={() => setView('load')}><b>{t('Load city')}</b></button><button onClick={() => setView('settings')}><b>{t('Settings')}</b></button></div>
        <Language />
      </nav>}
      <p className="credit">{t('Maps of Jakarta Pusat and Selatan:')} © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>
      {view !== 'home' && <div className="sub"><h2>{t(view === 'load' ? 'Load city' : 'Settings')}</h2>{view === 'load' ? <Saves g={g} list={saves} refresh={refresh} /> : <><Language /><Lessons g={g} /><h2>{t('Graphics')}</h2><Settings g={g} /><h2>{t('Sound')}</h2><SoundSettings /><h2>{t('Controls')}</h2><Keys /></>}<button onClick={() => setView('home')}>{t('Back')}</button></div>}
    </main>
  )
}
const Keys = () => <dl className="keymap">{KEYS.map(([k, d]) => <div key={k}><dt>{t(k)}</dt><dd>{t(d)}</dd></div>)}</dl>

export function PauseMenu({ g }: { g: Engine }) {
  const saved = useUI((u) => u.saved), set = useUI((u) => u.set), [saves, refresh] = useSaves(saved); useUI((u) => u.lang)
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.stopPropagation(); set({ paused: false }) } }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [set])
  return (
    <div className="veil"><section className="pause" role="dialog" aria-modal="true" aria-label={t('Paused')}>
      <div><h2>{t('Paused')}</h2><button className="primary" autoFocus onClick={() => set({ paused: false })}><b>{t('Resume')}</b></button><div className="slots">{['slot-1', 'slot-2', 'slot-3'].map((k) => <button key={k} onClick={() => void g.saveGame(k)}>{t('Save to {0}', slotName(k).toLowerCase())}{saves.some((s) => s.slot === k) && <small> {t('(replace)')}</small>}</button>)}</div><button onClick={() => void g.toMenu()}><b>{t('Save and quit to menu')}</b></button><h3><FolderOpen size={15} />{t('Saved cities')}</h3><Saves g={g} list={saves} refresh={refresh} /></div>
      <div><h3>{t('Language')}</h3><Language /><Lessons g={g} live /><h3>{t('Graphics')}</h3><Settings g={g} /><h3>{t('Sound')}</h3><SoundSettings /><h3>{t('Controls')}</h3><Keys /></div>
    </section></div>
  )
}
