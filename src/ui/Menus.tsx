import { useEffect, useRef, useState } from 'react'
import { FolderOpen, Trash2 } from 'lucide-react'
import type { Engine } from '../engine'
import type { Quality } from '../render/post'
import * as db from '../save/db'
import { useUI } from './store'
import { date, int, rp } from './format'
import { AREAS, REAL, type AreaId } from '../world/areas'

const slotName = (s: string) => (s.startsWith('auto') ? 'Autosave' : s.replace('slot-', 'Slot '))
function useSaves(v: unknown) { const [l, set] = useState<db.SaveMeta[]>([]), [k, bump] = useState(0); useEffect(() => { let on = true; void db.list().then((x) => { if (on) set(x) }); return () => { on = false } }, [k, v]); return [l, () => bump((n) => n + 1)] as const }

function Saves({ g, list, refresh }: { g: Engine; list: db.SaveMeta[]; refresh: () => void }) {
  const [sure, setSure] = useState('')
  if (!list.length) return <p className="dim">No saved cities yet.</p>
  return <ul className="saves">{list.map((s) => <li key={s.slot}><button onClick={() => void g.loadGame(s.slot)}><b>{slotName(s.slot)}</b><span>{date(s.day)}</span><small>{AREAS[s.area].name}, {s.mode}, {int(s.pop)} residents{s.mode === 'campaign' && `, ${rp(s.money)}`}</small></button><button className="icon" aria-label={`Delete ${slotName(s.slot)}`} onClick={() => { if (sure !== s.slot) { setSure(s.slot); return } setSure(''); void db.remove(s.slot).then(refresh) }}>{sure === s.slot ? 'Delete?' : <Trash2 size={15} />}</button></li>)}</ul>
}

function Settings({ g }: { g: Engine }) {
  const q = useUI((u) => u.quality), auto = useUI((u) => u.auto), edge = useUI((u) => u.edge), fps = useUI((u) => u.fps), set = useUI((u) => u.set)
  return (
    <div className="settings">
      <div className="chips" role="group" aria-label="Graphics quality">{(['low', 'medium', 'high', 'ultra'] as Quality[]).map((x) => <button key={x} aria-pressed={q === x} onClick={() => g.setQuality(x)}>{x}</button>)}</div>
      <label className="check"><input type="checkbox" checked={auto} onChange={(e) => set({ auto: e.target.checked })} />Lower quality automatically to keep the frame rate{fps > 0 && ` (now ${fps} fps)`}</label>
      <label className="check"><input type="checkbox" checked={edge} onChange={(e) => set({ edge: e.target.checked })} />Scroll when the pointer touches the screen edge</label>
    </div>
  )
}

const LEVELS = [['master', 'Overall'], ['music', 'Music'], ['city', 'City'], ['effects', 'Effects']] as const
function SoundSettings() {
  const v = useUI((u) => u.sound), set = useUI((u) => u.set)
  return (
    <div>
      {LEVELS.map(([k, n]) => <label key={k} className="row">{n}<input type="range" min={0} max={1} step={0.05} value={v[k]} disabled={v.muted} onChange={(e) => set({ sound: { ...v, [k]: +e.target.value } })} /><b>{Math.round(v[k] * 100)}</b></label>)}
      <label className="check"><input type="checkbox" checked={v.muted} onChange={(e) => set({ sound: { ...v, muted: e.target.checked } })} />Mute all sound</label>
    </div>
  )
}

const KEYS: [string, string][] = [['Drag', 'Move the map'], ['Right-drag', 'Rotate'], ['Wheel', 'Zoom to cursor'], ['W A S D', 'Move'], ['Q E', 'Turn 90°'], ['F1 to F4', 'Camera modes'], ['Double-click', 'Visit a building'], ['R', 'Rotate building'], ['B', 'Bulldoze'], ['Space, 1 2 3', 'Pause, speed'], ['P', 'Hide interface'], ['M', 'Mute']]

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
  return <div className="areas" role="group" aria-label="Area for a new city">
    {REAL.map((id) => <button key={id} aria-pressed={area === id} onClick={() => set({ area: id })}><Plan id={id} /><b>{AREAS[id].name}</b><small>{AREAS[id].blurb}</small></button>)}
    <button className="old" aria-pressed={area === 'classic'} onClick={() => set({ area: 'classic' })}><b>{AREAS.classic.name}</b><small>{AREAS.classic.blurb}</small></button>
  </div>
}

export function MainMenu({ g }: { g: Engine }) {
  const [saves, refresh] = useSaves(0), [view, setView] = useState<'home' | 'load' | 'settings'>('home'), last = saves[0], area = AREAS[useUI((u) => u.area)]
  return (
    <main className="menu">
      <div className="title"><h1>Jakarta</h1><p>Metropolis Rising</p></div>
      {view === 'home' && <nav>
        {last && <button className="primary" onClick={() => void g.loadGame(last.slot)}><b>Continue</b><small>{AREAS[last.area].name}, {last.mode}, {date(last.day)}</small></button>}
        <Areas />
        <button className={last ? '' : 'primary'} onClick={() => void g.newGame('campaign')}><b>The Great Jakarta Transformation</b><small>Seven missions in {area.name}</small></button>
        <button onClick={() => void g.newGame('sandbox')}><b>Sandbox</b><small>Unlimited money in {area.name}</small></button>
        <div className="pair"><button onClick={() => setView('load')}><b>Load city</b></button><button onClick={() => setView('settings')}><b>Settings</b></button></div>
      </nav>}
      <p className="credit">Maps of Jakarta Pusat and Selatan: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>
      {view !== 'home' && <div className="sub"><h2>{view === 'load' ? 'Load city' : 'Settings'}</h2>{view === 'load' ? <Saves g={g} list={saves} refresh={refresh} /> : <><Settings g={g} /><h2>Sound</h2><SoundSettings /><h2>Controls</h2><Keys /></>}<button onClick={() => setView('home')}>Back</button></div>}
    </main>
  )
}
const Keys = () => <dl className="keymap">{KEYS.map(([k, d]) => <div key={k}><dt>{k}</dt><dd>{d}</dd></div>)}</dl>

export function PauseMenu({ g }: { g: Engine }) {
  const saved = useUI((u) => u.saved), set = useUI((u) => u.set), [saves, refresh] = useSaves(saved)
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.stopPropagation(); set({ paused: false }) } }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [set])
  return (
    <div className="veil"><section className="pause" role="dialog" aria-modal="true" aria-label="Paused">
      <div><h2>Paused</h2><button className="primary" autoFocus onClick={() => set({ paused: false })}><b>Resume</b></button><div className="slots">{['slot-1', 'slot-2', 'slot-3'].map((k) => <button key={k} onClick={() => void g.saveGame(k)}>Save to {slotName(k).toLowerCase()}{saves.some((s) => s.slot === k) && <small> (replace)</small>}</button>)}</div><button onClick={() => void g.toMenu()}><b>Save and quit to menu</b></button><h3><FolderOpen size={15} />Saved cities</h3><Saves g={g} list={saves} refresh={refresh} /></div>
      <div><h3>Graphics</h3><Settings g={g} /><h3>Sound</h3><SoundSettings /><h3>Controls</h3><Keys /></div>
    </section></div>
  )
}
