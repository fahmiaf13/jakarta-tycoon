import { useEffect, useRef, useState, type CSSProperties, useMemo } from 'react'
import { Aperture, Bell, Box, Bus, CloudLightning, CloudRain, CloudSun, Cloudy, Eye, FastForward, Focus, Gauge, Landmark, Map as MapIcon, Menu, Orbit, Pause, Play, Smile, StepForward, Sun, Target, Trash2, Users, Volume2, VolumeX, Wallet, X } from 'lucide-react'
import type { Engine } from '../engine'
import type { CamMode } from '../input/camera'
import { RAMPS } from '../render/overlay'
import { DEFS } from '../world/catalog'
import { SKY_NAMES } from '../sim/weather'
import { useUI, type Snapshot } from './store'
import { AREAS } from '../world/areas'
import { DOZE, GROUPS, OVERLAYS, SELECT, sameTool } from './catalogue'
import { clock, date, delta, int, pct, rp } from './format'

const SKY = { sunny: Sun, cloudy: Cloudy, light: CloudRain, heavy: CloudRain, storm: CloudLightning }
const tone = (v: number) => (v > 0.6 ? 'good' : v > 0.42 ? 'mid' : 'bad')

function TopBar({ g, s }: { g: Engine; s: Snapshot }) {
  const sound = useUI((u) => u.sound), Sky = SKY[s.sky] ?? CloudSun, net = s.stats.income - s.stats.expense
  return (
    <header className="top">
      <div className="brand"><b>{AREAS[s.area].name}</b><span>{date(s.day)}</span></div>
      <div className="speed" role="group" aria-label="Simulation speed">
        {([[0, Pause, 'Pause (Space)'], [1, Play, 'Normal speed (1)'], [2, StepForward, 'Double speed (2)'], [4, FastForward, 'Fastest (3)']] as const).map(([v, I, t]) => <button key={v} data-tip={t} aria-label={t} aria-pressed={s.speed === v} onClick={() => g.setSpeed(v)}><I size={15} /></button>)}
      </div>
      <div className="clock" data-tip={SKY_NAMES[s.sky]}><Sky size={16} /><span>{clock(s.hour)}</span></div>
      <div className="stats">
        <div className={`stat ${s.mode === 'campaign' && s.money < 100 ? 'bad' : ''}`} data-tip={s.mode === 'campaign' ? `Income ${s.stats.income.toFixed(1)}, spending ${s.stats.expense.toFixed(1)} per day (Rp billion)` : 'Sandbox: build freely'}><Wallet size={16} /><div><b>{rp(s.money, s.mode)}</b>{s.mode === 'campaign' && <em className={net < 0 ? 'bad' : 'good'}>{delta(net)}/day</em>}</div></div>
        <div className="stat" data-tip={`${int(s.stats.jobs)} jobs, ${pct(s.stats.unemployment)} unemployed`}><Users size={16} /><div><b>{int(s.stats.pop)}</b><em>residents</em></div></div>
        <div className={`stat ${tone(s.stats.happy)}`} data-tip="Average happiness across homes"><Smile size={16} /><div><b>{pct(s.stats.happy)}</b><em>happy</em></div></div>
        <div className={`stat ${tone(s.flow)}`} data-tip={`${s.cars} vehicles on the road now`}><Gauge size={16} /><div><b>{pct(s.flow)}</b><em>traffic flow</em></div></div>
        <div className="stat" data-tip={`${int(s.brtRiders)} on the busway, ${s.lines} lines in service`}><Bus size={16} /><div><b>{int(s.riders)}</b><em>riders a day</em></div></div>
      </div>
      <button className="icon" data-tip={sound.muted ? 'Sound on (M)' : 'Mute (M)'} aria-label={sound.muted ? 'Sound on' : 'Mute'} onClick={() => useUI.getState().set({ sound: { ...sound, muted: !sound.muted } })}>{sound.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
      <button className="icon" data-tip="Menu (Esc)" aria-label="Menu" onClick={() => useUI.getState().set({ paused: true })}><Menu size={18} /></button>
    </header>
  )
}

function Toolbar({ g, s }: { g: Engine; s: Snapshot }) {
  const tool = useUI((u) => u.tool), [open, setOpen] = useState<string | null>(null), inland = useUI((u) => u.snap?.area !== 'classic'), groups = useMemo(() => (inland ? GROUPS.map((x) => ({ ...x, items: x.items.filter((i) => i.tool.k !== 'seawall') })) : GROUPS), [inland]), group = groups.find((x) => x.id === open)
  return (
    <>
      <nav className="tools" aria-label="Build">
        <button data-tip-r="Inspect (Esc)" aria-label="Inspect" aria-pressed={tool.k === 'select' && !open} onClick={() => { setOpen(null); g.setTool({ k: 'select' }) }}><SELECT size={19} /></button>
        {groups.map((x) => <button key={x.id} data-tip-r={x.name} aria-label={x.name} aria-pressed={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}><x.icon size={19} /></button>)}
        <button className="doze" data-tip-r="Bulldoze (B)" aria-label="Bulldoze" aria-pressed={tool.k === 'bulldoze'} onClick={() => { setOpen(null); g.setTool({ k: 'bulldoze' }) }}><DOZE size={19} /></button>
      </nav>
      {group && (
        <section className="tray" aria-label={group.name}>
          <h2>{group.name}<button className="icon" aria-label="Close" onClick={() => setOpen(null)}><X size={15} /></button></h2>
          <div>
            {group.items.map((it) => {
              const locked = !!it.def?.unlock && s.mode === 'campaign' && s.stats.pop < it.def.unlock, poor = s.mode === 'campaign' && s.money < it.cost
              return (
                <button key={it.name} className="item" disabled={locked} aria-pressed={sameTool(tool, it.tool)} onClick={() => g.setTool(sameTool(tool, it.tool) ? { k: 'select' } : it.tool)}>
                  <i style={it.color ? ({ '--c': it.color } as CSSProperties) : undefined} className={it.color ? 'sw' : ''}><it.icon size={17} /></i>
                  <span><b>{it.name}</b><small>{locked ? `Unlocks at ${int(it.def!.unlock!)} residents` : it.desc}</small></span>
                  <em className={poor ? 'bad' : ''}>{s.mode === 'sandbox' ? 'Free' : rp(it.cost)}{it.unit && s.mode !== 'sandbox' && <small>/{it.unit}</small>}</em>
                </button>
              )
            })}
          </div>
          {tool.k === 'build' && <p className="keys"><kbd>R</kbd> rotate <kbd>Right-click</kbd> cancel</p>}
        </section>
      )}
    </>
  )
}

const Bar = ({ v, c }: { v: number; c?: string }) => <i className="bar"><i style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%`, background: c }} /></i>
function Spark({ d, label }: { d: number[]; label: string }) {
  if (d.length < 3) return null; const lo = Math.min(...d), hi = Math.max(...d), k = hi - lo || 1
  return <svg className="spark" viewBox="0 0 100 26" preserveAspectRatio="none" role="img" aria-label={label}><polyline points={d.map((v, i) => `${(i / (d.length - 1)) * 100},${24 - ((v - lo) / k) * 21}`).join(' ')} /></svg>
}

function Mission({ g, s }: { g: Engine; s: Snapshot }) {
  if (s.mode === 'sandbox') return (
    <div className="pad">
      <h3>Sandbox</h3><p>No budget, no missions. Try a storm at rush hour.</p>
      <label className="row">Time of day<input type="range" min={0} max={23.9} step={0.1} value={s.hour} onChange={(e) => g.setHour(+e.target.value)} /><b>{clock(s.hour)}</b></label>
      <label className="check"><input type="checkbox" checked={s.lockHour} onChange={(e) => g.setHour(e.target.checked ? s.hour : null)} />Hold the clock</label>
      <div className="chips">{(['sunny', 'cloudy', 'light', 'heavy', 'storm'] as const).map((k) => { const I = SKY[k]; return <button key={k} aria-pressed={s.sky === k} onClick={() => g.setWeather(k)}><I size={14} />{SKY_NAMES[k]}</button> })}</div>
      <label className="check"><input type="checkbox" checked={s.lockWeather} onChange={(e) => g.setWeather(e.target.checked ? s.sky : null)} />Hold the weather</label>
    </div>
  )
  if (s.ended) return <div className="pad"><h3>The transformation is complete</h3><p>All seven missions are done. The city is yours to keep running.</p></div>
  return (
    <div className="pad">
      <small className="dim">Mission {s.mission + 1} of {s.missions}</small><h3>{s.missionTitle}</h3><p>{s.brief}</p>
      <ul className="goals">{s.goals.map((x) => <li key={x.text} className={x.done ? 'done' : ''}><span>{x.text}</span><b>{int(x.now)}{x.pct && '%'} <small>{x.below ? 'max ' : '/ '}{int(x.target)}{x.pct && '%'}</small></b><Bar v={x.below ? (x.done ? 1 : x.target / Math.max(x.now, 0.01)) : x.now / x.target} /></li>)}</ul>
      <p className="hint">{s.hint}</p>
      <div className="foot"><span>Reward {rp(s.reward)}</span>{s.focus && <button onClick={() => g.goto(s.focus![0], s.focus![1])}><Target size={14} />Show me</button>}</div>
    </div>
  )
}

function City({ s }: { s: Snapshot }) {
  const t = s.stats, D = [['Homes', t.demand.R, 'rgb(64 178 92)'], ['Shops', t.demand.C, 'rgb(58 136 224)'], ['Industry', t.demand.I, 'rgb(222 168 44)'], ['Offices', t.demand.O, 'rgb(44 190 196)']] as const, H = s.history
  const C = [['Health', t.cov.health], ['Education', t.cov.education], ['Safety', t.cov.police], ['Fire cover', t.cov.fire], ['Parks', t.cov.park], ['Waste', t.cov.waste]] as const
  return (
    <div className="pad">
      <h4>Demand</h4><dl className="bars">{D.map(([n, v, c]) => <div key={n}><dt>{n}</dt><dd><Bar v={v} c={c} /></dd></div>)}</dl>
      <h4>Service coverage</h4><dl className="bars">{C.map(([n, v]) => <div key={n}><dt>{n}</dt><dd><Bar v={v} /><b>{pct(v)}</b></dd></div>)}</dl>
      <h4>Supply</h4><dl className="kv"><div><dt>Power</dt><dd className={t.power[0] < t.power[1] ? 'bad' : ''}>{int(t.power[1])} of {int(t.power[0])} MW</dd></div><div><dt>Clean water</dt><dd className={t.water[0] < t.water[1] ? 'bad' : ''}>{int(t.water[1])} of {int(t.water[0])} ML</dd></div></dl>
      <h4>Condition</h4><dl className="kv"><div><dt>Unemployment</dt><dd>{pct(t.unemployment)}</dd></div><div><dt>Crime</dt><dd>{pct(t.crime)}</dd></div><div><dt>Air pollution</dt><dd>{pct(t.pollution)}</dd></div><div><dt>Flooded area</dt><dd className={s.flooded > 100 ? 'bad' : ''}>{((s.flooded * 400) / 1e6).toFixed(2)} km²</dd></div><div><dt>River above normal</dt><dd>{s.stage.toFixed(1)} m</dd></div><div><dt>Abandoned buildings</dt><dd>{int(t.abandoned)}</dd></div></dl>
      {H.length > 2 && <><h4>Population</h4><Spark d={H.map((h) => h.pop)} label="Population over time" /></>}
    </div>
  )
}

function Budget({ g, s }: { g: Engine; s: Snapshot }) {
  const net = s.stats.income - s.stats.expense
  return (
    <div className="pad">
      <h4>Tax rates</h4>
      {['Homes', 'Shops and offices', 'Industry'].map((n, i) => <label key={n} className="row">{n}<input type="range" min={0} max={0.25} step={0.01} value={s.tax[i]} onChange={(e) => g.setTax(i, +e.target.value)} /><b>{pct(s.tax[i])}</b></label>)}
      <h4>Daily budget <small>Rp billion</small></h4>
      <dl className="kv">{s.stats.books.map((b) => <div key={b.label}><dt>{b.label}</dt><dd className={b.v < 0 ? 'neg' : ''}>{delta(b.v)}</dd></div>)}<div className="sum"><dt>Net</dt><dd className={net < 0 ? 'bad' : 'good'}>{delta(net)}</dd></div></dl>
      {s.mode === 'campaign' && s.history.length > 2 && <><h4>Treasury</h4><Spark d={s.history.map((h) => h.money)} label="Treasury over time" /></>}
    </div>
  )
}

function News({ g, s }: { g: Engine; s: Snapshot }) {
  if (!s.notes.length) return <div className="pad"><p className="dim">Nothing to report yet. News from the districts lands here.</p></div>
  return <ul className="news">{s.notes.map((n) => <li key={n.id} className={n.kind}><button disabled={!n.at} onClick={() => n.at && g.goto(n.at[0], n.at[1], 160)}><span>{n.text}</span><small>{date(n.day)}</small></button></li>)}</ul>
}

function Side({ g, s }: { g: Engine; s: Snapshot }) {
  const [tab, setTab] = useState('mission'), T = [['mission', s.mode === 'sandbox' ? 'Sandbox' : 'Mission', Target], ['city', 'City', Landmark], ['budget', 'Budget', Wallet], ['news', 'News', Bell]] as const
  return (
    <aside className="side">
      <div className="tabs" role="tablist">{T.map(([id, n, I]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(tab === id ? '' : id)}><I size={15} />{n}</button>)}</div>
      {tab && <div className="body" role="tabpanel">{tab === 'mission' ? <Mission g={g} s={s} /> : tab === 'city' ? <City s={s} /> : tab === 'budget' ? <Budget g={g} s={s} /> : <News g={g} s={s} />}</div>}
    </aside>
  )
}

function Inspector({ g, s }: { g: Engine; s: Snapshot }) {
  const b = s.sel; if (!b) return null; const d = DEFS[b.def]
  const status = b.prog < 1 ? `Under construction, ${pct(b.prog)}` : b.fire > 0 ? 'On fire' : b.abandon ? 'Abandoned' : b.depth > 0.12 ? `Flooded, ${b.depth.toFixed(1)} m of water` : b.supply < 0.97 ? 'Short of power' : 'Operating'
  return (
    <section className="inspect" aria-label="Selected building">
      <div className="who"><h2>{b.title || d.name}</h2><p>{b.title ? `${d.name}, ${b.place}` : b.place}</p><span className={status === 'Operating' ? 'good' : b.prog < 1 ? 'mid' : 'bad'}>{status}</span></div>
      <dl>
        {!!d.pop && <div><dt>Residents</dt><dd>{int(b.pop)}<small> / {int(d.pop)}</small></dd></div>}{!!d.jobs && <div><dt>Workers</dt><dd>{int(b.jobs)}<small> / {int(d.jobs)}</small></dd></div>}
        {!!d.pop && <div><dt>Happiness</dt><dd className={tone(b.happy)}>{pct(b.happy)}</dd></div>}<div><dt>Land value</dt><dd>{pct(b.land)}</dd></div><div><dt>Pollution</dt><dd>{pct(b.pollution)}</dd></div>
        {!!d.power && <div><dt>{d.power < 0 ? 'Generates' : 'Power'}</dt><dd>{Math.abs(d.power)} MW</dd></div>}{d.upkeep > 0 && <div><dt>Upkeep</dt><dd>{d.upkeep.toFixed(2)}<small>/day</small></dd></div>}
      </dl>
      {d.desc && <p className="desc">{d.desc}</p>}
      <div className="acts"><button onClick={() => { const [x, z] = [b.x, b.z]; g.setCam('close'); g.goto(x, z, Math.max(30, Math.min(140, d.height * 1.6))) }}><Focus size={15} />Visit</button><button className="danger" onClick={() => g.demolish()}><Trash2 size={15} />Demolish</button><button className="icon" aria-label="Close" onClick={() => g.select(null)}><X size={16} /></button></div>
    </section>
  )
}

function Views({ g }: { g: Engine }) {
  const cam = useUI((u) => u.cam), ov = useUI((u) => u.overlay), [open, setOpen] = useState(false), cur = OVERLAYS.find((o) => o.id === ov)!
  const V: [CamMode, string, typeof Box][] = [['iso', 'Isometric (F1)', Box], ['orbit', 'Free orbit (F2)', Orbit], ['close', 'Street level (F3)', Aperture], ['district', 'District (F4)', MapIcon]]
  return (
    <div className="views">
      {open && <div className="pick">{OVERLAYS.map((o) => <button key={o.id} aria-pressed={o.id === ov} onClick={() => { g.setOverlay(o.id); setOpen(false) }}><o.icon size={14} />{o.name}</button>)}</div>}
      {cur.ramp && <div className="legend"><b>{cur.name}</b><i style={{ background: `linear-gradient(90deg, ${RAMPS[cur.ramp].map((c) => `rgb(${c.join()})`).join()})` }} /><span>{cur.lo}</span><span>{cur.hi}</span></div>}
      <div className="seg">
        <button data-tip-t="Data overlays" aria-label="Data overlays" aria-expanded={open} aria-pressed={ov !== 'none'} onClick={() => setOpen(!open)}><Eye size={17} /></button><hr />
        {V.map(([m, n, I]) => <button key={m} data-tip-t={n} aria-label={n} aria-pressed={cam === m} onClick={() => g.setCam(m)}><I size={17} /></button>)}
      </div>
    </div>
  )
}

/** Cost tag that trails the cursor while a tool is active. */
function CursorTag() {
  const hint = useUI((u) => u.hint), sandbox = useUI((u) => u.snap?.mode === 'sandbox'), ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const f = (e: PointerEvent) => { if (ref.current) ref.current.style.transform = `translate(${Math.min(e.clientX + 18, innerWidth - 240)}px, ${Math.min(e.clientY + 18, innerHeight - 60)}px)` }; addEventListener('pointermove', f); return () => removeEventListener('pointermove', f) }, [])
  return <div ref={ref} className={`tag ${hint ? '' : 'off'} ${hint?.ok ? '' : 'bad'}`}>{hint && <><span>{hint.text}</span>{hint.cost > 0 && !sandbox && <b>{rp(hint.cost)}</b>}</>}</div>
}

function EventCard({ g, s }: { g: Engine; s: Snapshot }) {
  const e = s.event; if (!e) return null
  return <div className="veil"><section className="event" role="dialog" aria-modal="true" aria-label={e.title}><h2>{e.title}</h2><p>{e.body}</p><div>{e.choices.map((c, i) => <button key={c.label} autoFocus={i === 0} onClick={() => g.choose(i)}><b>{c.label}</b><small>{c.effect}</small></button>)}</div></section></div>
}

export function Hud({ g }: { g: Engine }) {
  const s = useUI((u) => u.snap), photo = useUI((u) => u.photo); if (!s) return null
  if (photo) return <button className="unphoto" onClick={() => useUI.getState().set({ photo: false })}>Show interface <kbd>P</kbd></button>
  return <div className="hud"><TopBar g={g} s={s} /><Toolbar g={g} s={s} /><Side g={g} s={s} /><Inspector g={g} s={s} /><Views g={g} /><CursorTag /><EventCard g={g} s={s} /></div>
}
