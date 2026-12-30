'use no memo' // the compiler would keep t('…') results after the language changes; see core/lang.ts
import { useEffect, useRef, useState, type CSSProperties, useMemo } from 'react'
import { Aperture, Bell, Box, Bus, CloudLightning, CloudRain, CloudSun, Cloudy, Eye, FastForward, Focus, Gauge, HardHat, Inbox, Landmark, Map as MapIcon, MapPin, Menu, Orbit, Pause, Play, Smile, StepForward, Sun, Target, Scale, Trash2, Undo2, Users, Vote, Volume2, VolumeX, Wallet, X } from 'lucide-react'
import type { Engine } from '../engine'
import type { CamMode } from '../input/camera'
import { RAMPS } from '../render/overlay'
import { DEFS } from '../world/catalog'
import { SKY_NAMES } from '../sim/weather'
import { useUI, type Snapshot } from './store'
import { AREAS } from '../world/areas'
import { number, t } from '../core/lang'
import { MAX_POLICIES, POLICIES, POLICY_FEE } from '../sim/policy'
import { MAX_WORKS } from '../sim/projects'
import { CREWS, HIRE, KINDS, MAX_CREWS, WAGE } from '../sim/desk'
import { DEPTS, FUND_MAX, FUND_MIN, MAX_FOCUS } from '../sim/govern'
import { STEPS } from './guide'
import { FACILITIES } from '../sim/facilities'
import { DOZE, GROUPS, OVERLAYS, SELECT, sameTool } from './catalogue'
import { clock, date, delta, int, pct, rp } from './format'

const SKY = { sunny: Sun, cloudy: Cloudy, light: CloudRain, heavy: CloudRain, storm: CloudLightning }
const tone = (v: number) => (v > 0.6 ? 'good' : v > 0.42 ? 'mid' : 'bad')

function TopBar({ g, s }: { g: Engine; s: Snapshot }) {
  const sound = useUI((u) => u.sound), Sky = SKY[s.sky] ?? CloudSun, net = s.stats.income - s.stats.expense
  return (
    <header className="top">
      <div className="brand"><b>{AREAS[s.area].name}</b><span>{date(s.day)}</span></div>
      <div className="speed" role="group" aria-label={t('Simulation speed')}>
        {([[0, Pause, 'Pause (Space)'], [1, Play, 'Normal speed (1)'], [2, StepForward, 'Double speed (2)'], [4, FastForward, 'Fastest (3)']] as const).map(([v, I, n]) => <button key={v} data-tip={t(n)} aria-label={t(n)} aria-pressed={s.speed === v} onClick={() => g.setSpeed(v)}><I size={15} /></button>)}
      </div>
      <div className="clock" data-tip={t(SKY_NAMES[s.sky])}><Sky size={16} /><span>{clock(s.hour)}</span></div>
      <div className="stats">
        <div className={`stat ${s.mode === 'campaign' && s.money < 100 ? 'bad' : ''}`} data-tip={s.mode === 'campaign' ? t('Income {0}, spending {1} per day (Rp billion)', number(s.stats.income, 1), number(s.stats.expense, 1)) : t('Sandbox: build freely')}><Wallet size={16} /><div><b>{rp(s.money, s.mode)}</b>{s.mode === 'campaign' && <em className={net < 0 ? 'bad' : 'good'}>{delta(net)}{t('/day')}</em>}</div></div>
        <div className="stat" data-tip={t('{0} jobs, {1} unemployed', int(s.stats.jobs), pct(s.stats.unemployment))}><Users size={16} /><div><b>{int(s.stats.pop)}</b><em>{t('residents')}</em></div></div>
        <div className={`stat ${tone(s.stats.happy)}`} data-tip={t('Average happiness across homes')}><Smile size={16} /><div><b>{pct(s.stats.happy)}</b><em>{t('happy')}</em></div></div>
        <div className={`stat ${tone(s.flow)}`} data-tip={t('{0} vehicles on the road now', int(s.cars))}><Gauge size={16} /><div><b>{pct(s.flow)}</b><em>{t('traffic flow')}</em></div></div>
        {s.mode === 'campaign' && <div className={`stat ${s.office.support >= 0.55 ? 'good' : s.office.support >= 0.5 ? 'mid' : 'bad'}`} data-tip={t('Would vote for you. You need 50% on election day. Term {0}', s.office.term)}><Vote size={16} /><div><b>{pct(s.office.support)}</b><em>{t('vote in {0} days', s.office.days)}</em></div></div>}
        <div className="stat" data-tip={t('{0} on the busway, {1} lines in service', int(s.brtRiders), s.lines)}><Bus size={16} /><div><b>{int(s.riders)}</b><em>{t('riders a day')}</em></div></div>
      </div>
      <button className="icon" data-tip={t(sound.muted ? 'Sound on (M)' : 'Mute (M)')} aria-label={t(sound.muted ? 'Sound on' : 'Mute')} onClick={() => useUI.getState().set({ sound: { ...sound, muted: !sound.muted } })}>{sound.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
      <button className="icon" data-tip={t('Menu (Esc)')} aria-label={t('Menu')} onClick={() => useUI.getState().set({ paused: true })}><Menu size={18} /></button>
    </header>
  )
}

/** Drawing by hand belongs to the sandbox; in the campaign the departments propose and the governor decides. */
function Toolbar({ g, s }: { g: Engine; s: Snapshot }) {
  const tool = useUI((u) => u.tool), [open, setOpen] = useState<string | null>(null), inland = useUI((u) => u.snap?.area !== 'classic'), groups = useMemo(() => GROUPS.map((x) => ({ ...x, items: x.items.filter((i) => !inland || i.tool.k !== 'seawall') })), [inland]), group = groups.find((x) => x.id === open)
  return (
    <>
      <nav className="tools" aria-label={t('Build')}>
        <button data-tip-r={t('Inspect (Esc)')} aria-label={t('Inspect')} aria-pressed={tool.k === 'select' && !open} onClick={() => { setOpen(null); g.setTool({ k: 'select' }) }}><SELECT size={19} /></button>
        {groups.map((x) => <button key={x.id} data-g={x.id} data-tip-r={t(x.name)} aria-label={t(x.name)} aria-pressed={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}><x.icon size={19} /></button>)}
        <button className="undo" data-tip-r={t('Undo (Z)')} aria-label={t('Undo')} disabled={!s.undo} onClick={() => g.undo()}><Undo2 size={19} /></button>
        <button className="doze" data-tip-r={t('Bulldoze (B)')} aria-label={t('Bulldoze')} aria-pressed={tool.k === 'bulldoze'} onClick={() => { setOpen(null); g.setTool({ k: 'bulldoze' }) }}><DOZE size={19} /></button>
      </nav>
      {group && (
        <section className="tray" aria-label={t(group.name)}>
          <h2>{t(group.name)}<button className="icon" aria-label={t('Close')} onClick={() => setOpen(null)}><X size={15} /></button></h2>
          <div>
            {group.items.map((it) => {
              return (
                <button key={it.name} className="item" aria-pressed={sameTool(tool, it.tool)} onClick={() => g.setTool(sameTool(tool, it.tool) ? { k: 'select' } : it.tool)}>
                  <i style={it.color ? ({ '--c': it.color } as CSSProperties) : undefined} className={it.color ? 'sw' : ''}><it.icon size={17} /></i>
                  <span><b>{t(it.name)}</b><small>{t(it.desc)}</small></span>
                  <em>{t('Free')}</em>
                </button>
              )
            })}
          </div>
          {tool.k === 'build' && <p className="keys"><kbd>R</kbd> {t('rotate')} <kbd>{t('Right-click')}</kbd> {t('cancel')}</p>}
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
      <h3>{t('Sandbox')}</h3><p>{t('No budget, no missions. Try a storm at rush hour.')}</p>
      <label className="row">{t('Time of day')}<input type="range" min={0} max={23.9} step={0.1} value={s.hour} onChange={(e) => g.setHour(+e.target.value)} /><b>{clock(s.hour)}</b></label>
      <label className="check"><input type="checkbox" checked={s.lockHour} onChange={(e) => g.setHour(e.target.checked ? s.hour : null)} />{t('Hold the clock')}</label>
      <div className="chips">{(['sunny', 'cloudy', 'light', 'heavy', 'storm'] as const).map((k) => { const I = SKY[k]; return <button key={k} aria-pressed={s.sky === k} onClick={() => g.setWeather(k)}><I size={14} />{t(SKY_NAMES[k])}</button> })}</div>
      <label className="check"><input type="checkbox" checked={s.lockWeather} onChange={(e) => g.setWeather(e.target.checked ? s.sky : null)} />{t('Hold the weather')}</label>
    </div>
  )
  if (s.ended) return <div className="pad"><h3>{t('The transformation is complete')}</h3><p>{t('Every mission is done. The city is yours to keep running.')}</p></div>
  return (
    <div className="pad">
      <small className="dim">{t('Mission {0} of {1}', s.mission + 1, s.missions)}</small><h3>{t(s.missionTitle)}</h3><p>{t(s.brief)}</p>
      <ul className="goals">{s.goals.map((x) => <li key={x.text} className={x.done ? 'done' : ''}><span>{t(x.text)}</span><b>{int(x.now)}{x.pct && '%'} <small>{x.below ? t('max') + ' ' : '/ '}{int(x.target)}{x.pct && '%'}</small></b><Bar v={x.below ? (x.done ? 1 : x.target / Math.max(x.now, 0.01)) : x.now / x.target} /></li>)}</ul>
      <p className="hint">{t(s.hint)}</p>
      <div className="foot"><span>{t('Reward {0}', rp(s.reward))}</span>{s.focus && <button data-g="show" onClick={() => g.goto(s.focus![0], s.focus![1])}><Target size={14} />{t('Show me')}</button>}</div>
    </div>
  )
}

function City({ g, s }: { g: Engine; s: Snapshot }) {
  const v = s.stats, D = [['Homes', v.demand.R, 'rgb(64 178 92)'], ['Shops', v.demand.C, 'rgb(58 136 224)'], ['Industry', v.demand.I, 'rgb(222 168 44)'], ['Offices', v.demand.O, 'rgb(44 190 196)']] as const, H = s.history
  const C = [['Health', v.cov.health], ['Education', v.cov.education], ['Safety', v.cov.police], ['Fire cover', v.cov.fire], ['Parks', v.cov.park], ['Waste', v.cov.waste]] as const
  return (
    <div className="pad">
      {s.mode === 'sandbox' && <><h4>{t('Demand')}</h4><dl className="bars">{D.map(([n, q, c]) => <div key={n}><dt>{t(n)}</dt><dd><Bar v={q} c={c} /></dd></div>)}</dl></>}
      {s.ruins.length > 0 && <><h4>{t('Burnt plots: {0}', s.ruins.length)}</h4><ul className="ruins">{s.ruins.map((r) => <li key={r.id}><button onClick={() => g.goto(r.x, r.z, 160)}><b>{t(r.name)}</b><small>{r.place}</small></button><button disabled={s.money < r.cost} onClick={() => g.rebuild(r.id)}>{t('Rebuild')} <small>{rp(r.cost)}</small></button></li>)}</ul></>}
      <h4>{t('Service coverage')}</h4><dl className="bars">{C.map(([n, q]) => <div key={n}><dt>{t(n)}</dt><dd><Bar v={q} /><b>{pct(q)}</b></dd></div>)}</dl>
      <h4>{t('Supply')}</h4><dl className="kv"><div><dt>{t('Power')}</dt><dd className={v.power[0] < v.power[1] ? 'bad' : ''}>{t('{0} of {1}', int(v.power[1]), int(v.power[0]))} MW</dd></div><div><dt>{t('Clean water')}</dt><dd className={v.water[0] < v.water[1] ? 'bad' : ''}>{t('{0} of {1}', int(v.water[1]), int(v.water[0]))} ML</dd></div></dl>
      <h4>{t('Condition')}</h4><dl className="kv"><div><dt>{t('Unemployment')}</dt><dd>{pct(v.unemployment)}</dd></div><div><dt>{t('Crime')}</dt><dd>{pct(v.crime)}</dd></div><div><dt>{t('Air pollution')}</dt><dd>{pct(v.pollution)}</dd></div><div><dt>{t('Flooded area')}</dt><dd className={s.flooded > 100 ? 'bad' : ''}>{number((s.flooded * 400) / 1e6, 2)} km²</dd></div><div><dt>{t('River above normal')}</dt><dd>{number(s.stage, 1)} m</dd></div><div><dt>{t('Abandoned buildings')}</dt><dd>{int(v.abandoned)}</dd></div></dl>
      {H.length > 2 && <><h4>{t('Population')}</h4><Spark d={H.map((h) => h.pop)} label={t('Population over time')} /></>}
    </div>
  )
}

function Budget({ g, s }: { g: Engine; s: Snapshot }) {
  const net = s.stats.income - s.stats.expense
  return (
    <div className="pad">
      <h4>{t('Tax rates')}</h4>
      {['Homes', 'Shops and offices', 'Industry'].map((n, i) => <label key={n} className="row">{t(n)}<input type="range" min={0} max={0.25} step={0.01} value={s.tax[i]} onChange={(e) => g.setTax(i, +e.target.value)} /><b>{pct(s.tax[i])}</b></label>)}
      {s.mode === 'campaign' && <><h4>{t('Departments')}</h4><p className="note">{t('Cuts save money at once, but the service fades over two weeks. Extra money helps less than a cut hurts.')}</p>
        {DEPTS.map((d) => { const q = s.depts.find((k) => k.id === d.id)!; return <label key={d.id} className="row fund"><span>{t(d.name)}</span><input type="range" min={FUND_MIN} max={FUND_MAX} step={0.1} value={q.fund} onChange={(e) => g.fund(d.id, +e.target.value)} /><b>{pct(q.fund)}</b><small className={q.grade < 0.95 ? 'bad' : q.grade > 1.02 ? 'good' : ''}>{t('Rp {0} billion a day, working at {1}', number(q.cost, 1), pct(q.grade))}{q.fund < 1 && <><br />{t(d.less)}</>}</small></label> })}</>}
      <h4>{t('Daily budget')} <small>{t('Rp billion')}</small></h4>
      <dl className="kv">{s.stats.books.map((b) => <div key={b.label}><dt>{t(b.label)}</dt><dd className={b.v < 0 ? 'neg' : ''}>{delta(b.v)}</dd></div>)}<div className="sum"><dt>{t('Net')}</dt><dd className={net < 0 ? 'bad' : 'good'}>{delta(net)}</dd></div></dl>
      {s.mode === 'campaign' && s.history.length > 2 && <><h4>{t('Treasury')}</h4><Spark d={s.history.map((h) => h.money)} label={t('Treasury over time')} /></>}
    </div>
  )
}

const WARD = [['Health', 'health'], ['Education', 'education'], ['Safety', 'police'], ['Fire cover', 'fire'], ['Waste', 'waste'], ['Roads', 'road'], ['Drains', 'drain']] as const
/** Asks the departments for a public building, here or wherever it helps most. */
function Ask({ g, s, ward = '' }: { g: Engine; s: Snapshot; ward?: string }) {
  const [def, setDef] = useState(FACILITIES[0]), L = ward ? FACILITIES.filter((f) => !['university', 'powerplant', 'waterplant'].includes(f)) : FACILITIES, need = DEFS[def].unlock ?? 0, locked = s.stats.pop < need
  return <div className="ask"><select aria-label={t('Public building')} value={def} onChange={(e) => setDef(e.target.value)}>{L.map((f) => <option key={f} value={f}>{t(DEFS[f].name)}, {rp(DEFS[f].cost)}</option>)}</select><button disabled={locked} onClick={() => g.askSite(def, ward)}>{t('Ask for one')}</button><small>{locked ? t('Unlocks at {0} residents', int(need)) : t(DEFS[def].desc)}</small></div>
}
function Projects({ g, s }: { g: Engine; s: Snapshot }) {
  const on = s.projects.filter((p) => p.active), L = s.projects.filter((p) => !p.active).sort((a, b) => Number(b.needed) - Number(a.needed)), full = on.length >= MAX_WORKS, free = s.mode === 'sandbox'
  const show = (id: number, tip = 'Show the route') => <button className="icon" aria-label={t(tip)} data-tip={t(tip)} aria-pressed={s.route === id} onClick={() => g.showRoute(id)}><Eye size={15} /></button>
  return (
    <div className="pad projects">
      <h4>{t('Being built: {0} of {1}', on.length, MAX_WORKS)}</h4>
      <ul className="reports">{on.map((p) => <li key={p.id} className="on"><b>{t(p.title)}<em>{t('{0} days left', p.left)}</em></b><Bar v={1 - p.left / p.days} /><div className="acts">{show(p.id)}</div></li>)}</ul>
      <h4>{t('Public works')}</h4>
      <p className="note">{t('A proposal waits until you decide. Streets are slower while they are being dug up. After a no, the department leaves that place alone for a while.')}</p>
      {!L.length && <p className="dim">{t('Nothing on the table. The departments are drawing.')}</p>}
      <ul className="reports">{L.map((p) => <li key={p.id} data-need={p.needed || undefined}>
        <b>{t(p.title)}{p.needed && <em>{t('Mission')}</em>}</b><p>{t(p.gain)}</p>
        <div className="acts">{show(p.id)}<button onClick={() => g.reject(p.id)}>{t('Reject')}</button><button disabled={full || (!free && s.money < p.cost)} onClick={() => g.approve(p.id)}>{t('Approve')} <small>{rp(p.cost)}, {t('{0} days', p.days)}</small></button></div>
      </li>)}</ul>
      <h4>{t('Public buildings')}</h4>
      {s.rising.length > 0 && <ul className="reports">{s.rising.map((b) => <li key={b.id} className="on"><b>{t(DEFS[b.def].name)}<em>{t('Being built')}</em></b><small>{b.place}</small><Bar v={b.prog} /></li>)}</ul>}
      <p className="note">{t('The departments pick the plot that helps most people. If homes stand on it, the kelurahan will remember on election day.')}</p>
      <ul className="reports">{[...s.sites].sort((a, b) => Number(b.asked) - Number(a.asked) || Number(b.needed) - Number(a.needed)).map((p) => <li key={p.id} data-need={p.needed || undefined}>
        <b>{t(DEFS[p.def].name)}{(p.needed || p.asked) && <em>{t(p.needed ? 'Mission' : 'You asked')}</em>}</b><small>{p.place} · {rp(p.cost)}</small><p>{t(p.gain)}.{p.clear > 0 && <span className="bad"> {t('Buildings cleared: {0}, with {1} residents and {2} jobs.', p.clear, int(p.moved), int(p.jobs))}</span>}</p>
        <div className="acts">{show(p.id, 'Show the plot')}<button onClick={() => g.rejectSite(p.id)}>{t('Reject')}</button><button onClick={() => g.otherSite(p.id)}>{t('Other plot')}</button><button disabled={s.money < p.cost} onClick={() => g.approveSite(p.id)}>{t('Approve')}</button></div>
      </li>)}</ul>
      <Ask g={g} s={s} />
    </div>
  )
}
const SEV = ['', 'New', 'Urgent', 'Critical']
function Reports({ g, s }: { g: Engine; s: Snapshot }) {
  const d = s.desk, L = [...d.reports].sort((a, b) => Number(a.left > 0) - Number(b.left > 0) || b.sev - a.sev || a.id - b.id), none = d.busy >= d.crews
  return (
    <div className="pad">
      <h4>{t('Crews at work: {0} of {1}', d.busy, d.crews)}</h4>
      <div className="crews"><button disabled={d.crews >= MAX_CREWS || s.money < HIRE} onClick={() => g.staff(1)}>{t('Hire a crew')} <small>{rp(HIRE)}</small></button><button disabled={d.crews <= CREWS || none} onClick={() => g.staff(-1)}>{t('Let one go')}</button></div>
      <p className="note">{t('An extra crew also costs Rp {0} billion a day. A report left alone gets worse every 12 days, and costs more to settle.', number(WAGE, 1))}</p>
      {!L.length && <p className="dim">{t('No open reports. Enjoy the quiet.')}</p>}
      <ul className="reports">{L.map((r) => <li key={r.id} data-sev={r.sev} className={r.left ? 'on' : ''}>
        <b>{t(KINDS[r.kind].title)}<em>{r.left ? t('{0} days left', r.left) : t(SEV[r.sev])}</em></b><small>{r.ward}</small><p>{t(KINDS[r.kind].text)}</p>
        <div className="acts"><button className="icon" aria-label={t('Visit')} disabled={!r.at} onClick={() => r.at && g.goto(r.at[0], r.at[1], 260)}><Focus size={14} /></button>{r.left ? <button onClick={() => g.sendCrew(r.id)}>{t('Call the crew back')}</button> : <button disabled={none || s.money < r.cost} onClick={() => g.sendCrew(r.id)}>{t('Send a crew')} <small>{rp(r.cost)}, {t('{0} days', r.days)}</small></button>}</div>
      </li>)}</ul>
    </div>
  )
}

function Wards({ g, s }: { g: Engine; s: Snapshot }) {
  const [open, setOpen] = useState(''), L = [...s.wards].sort((a, b) => Math.round(a.happy * 100) - Math.round(b.happy * 100) || a.name.localeCompare(b.name)), full = s.focusOn.length >= MAX_FOCUS
  return (
    <div className="pad">
      <p>{t('Unhappiest first. Up to {0} kelurahan can have priority: extra health, police, fire, cleaning and flood crews, taken from everywhere else.', MAX_FOCUS)}</p>
      <h4>{t('Priority: {0} of {1}', s.focusOn.length, MAX_FOCUS)}</h4>
      <ul className="wards">{L.map((w) => { const on = s.focusOn.includes(w.name), show = open === w.name; return (
        <li key={w.name} className={on ? 'on' : ''}>
          <button aria-expanded={show} onClick={() => setOpen(show ? '' : w.name)}><span><b>{w.name}</b><small>{int(w.pop)} {t('residents')}{w.issue && <> · <i>{t(w.issue)}</i></>}</small></span><em className={tone(w.happy)}>{pct(w.happy)}</em></button>
          {show && <div>
            <dl className="bars">{WARD.map(([n, k]) => <div key={k}><dt>{t(n)}</dt><dd><Bar v={w[k]} /><b>{pct(w[k])}</b></dd></div>)}</dl>
            <dl className="kv"><div><dt>{t('Would vote for you')}</dt><dd className={s.office.votes[w.name] < 0.5 ? 'bad' : ''}>{pct(s.office.votes[w.name] ?? 0)}</dd></div><div><dt>{t('Flooded days, last 30')}</dt><dd className={w.wet > 2 ? 'bad' : ''}>{w.wet}</dd></div><div><dt>{t('Air pollution')}</dt><dd>{pct(w.pollution)}</dd></div></dl>
            <div className="acts"><button onClick={() => g.goto(w.x, w.z, 260)}><Focus size={14} />{t('Visit')}</button><button aria-pressed={on} disabled={!on && full} onClick={() => g.prioritise(w.name)}>{t(on ? 'End priority' : 'Give priority')}</button></div>
            <Ask g={g} s={s} ward={w.name} />
          </div>}
        </li>) })}</ul>
    </div>
  )
}

function Policy({ g, s }: { g: Engine; s: Snapshot }) {
  const full = s.policies.length >= MAX_POLICIES
  return (
    <div className="pad">
      <p>{t('Choose up to {0}. Starting one costs {1}; dropping one is free.', MAX_POLICIES, rp(POLICY_FEE, s.mode === 'sandbox' ? undefined : s.mode))}</p>
      {s.spells.length > 0 && <><h4>{t('Happening now')}</h4><dl className="kv">{s.spells.map((p) => <div key={p.name}><dt>{t(p.name)}</dt><dd>{t('{0} days left', p.until - s.day)}</dd></div>)}</dl></>}
      <h4>{t('Policies in force: {0} of {1}', s.policies.length, MAX_POLICIES)}</h4>
      <ul className="policies">{POLICIES.map((p) => { const on = s.policies.includes(p.id); return <li key={p.id}><button role="switch" aria-checked={on} disabled={!on && full} onClick={() => g.policy(p.id)}><b>{t(p.name)}<i /></b><span>{t(p.desc)}</span><small className="good">{t(p.gain)}</small><small className="mid">{t(p.pain)}</small></button></li> })}</ul>
    </div>
  )
}

function News({ g, s }: { g: Engine; s: Snapshot }) {
  if (!s.notes.length) return <div className="pad"><p className="dim">{t('Nothing to report yet. News from the districts lands here.')}</p></div>
  return <ul className="news">{s.notes.map((n) => <li key={n.id} className={n.kind}><button disabled={!n.at} onClick={() => n.at && g.goto(n.at[0], n.at[1], 160)}><span>{t(n.text)}</span><small>{date(n.day)}</small></button></li>)}</ul>
}

function Side({ g, s }: { g: Engine; s: Snapshot }) {
  const [tab, setTab] = useState('mission'), T = [['mission', s.mode === 'sandbox' ? 'Sandbox' : 'Mission', Target], ['city', 'City', Landmark], ...(s.mode === 'campaign' ? [['works', 'Projects', HardHat] as const, ['desk', 'Reports', Inbox] as const, ['wards', 'Kelurahan', MapPin] as const] : []), ['budget', 'Budget', Wallet], ['policy', 'Policy', Scale], ['news', 'News', Bell]] as const, waiting = s.desk.reports.filter((r) => !r.left).length
  return (
    <aside className="side">
      <div className="tabs" role="tablist">{T.map(([id, n, I]) => <button key={id} data-g={'tab-' + id} role="tab" aria-selected={tab === id} aria-label={t(n)} data-tip={tab === id ? undefined : t(n)} onClick={() => setTab(tab === id ? '' : id)}><I size={16} />{tab === id && t(n)}{id === 'desk' && tab !== id && waiting > 0 && <sup>{waiting}</sup>}</button>)}</div>
      {tab && <div className="body" role="tabpanel">{tab === 'mission' ? <Mission g={g} s={s} /> : tab === 'city' ? <City g={g} s={s} /> : tab === 'works' ? (s.mode === 'campaign' ? <Projects g={g} s={s} /> : null) : tab === 'desk' ? (s.mode === 'campaign' ? <Reports g={g} s={s} /> : null) : tab === 'wards' ? (s.mode === 'campaign' ? <Wards g={g} s={s} /> : null) : tab === 'budget' ? <Budget g={g} s={s} /> : tab === 'policy' ? <Policy g={g} s={s} /> : <News g={g} s={s} />}</div>}
    </aside>
  )
}

function Inspector({ g, s }: { g: Engine; s: Snapshot }) {
  // nothing takes a demolition back in the campaign, so it asks once more
  const [sure, setSure] = useState(-1)
  const b = s.sel; if (!b) return null; const d = DEFS[b.def]
  const status = b.prog < 1 ? t('Under construction, {0}', pct(b.prog)) : b.fire > 0 ? t('On fire') : b.abandon ? t('Abandoned') : b.depth > 0.12 ? t('Flooded, {0} m of water', number(b.depth, 1)) : b.supply < 0.97 ? t('Short of power') : t('Operating')
  return (
    <section className="inspect" aria-label={t('Selected building')}>
      <div className="who"><h2>{b.title || t(d.name)}</h2><p>{b.title ? `${t(d.name)}, ${b.place}` : b.place}</p><span className={status === t('Operating') ? 'good' : b.prog < 1 ? 'mid' : 'bad'}>{status}</span></div>
      <dl>
        {!!d.pop && <div><dt>{t('Residents')}</dt><dd>{int(b.pop)}<small> / {int(d.pop)}</small></dd></div>}{!!d.jobs && <div><dt>{t('Workers')}</dt><dd>{int(b.jobs)}<small> / {int(d.jobs)}</small></dd></div>}
        {!!d.pop && <div><dt>{t('Happiness')}</dt><dd className={tone(b.happy)}>{pct(b.happy)}</dd></div>}<div><dt>{t('Land value')}</dt><dd>{pct(b.land)}</dd></div><div><dt>{t('Pollution')}</dt><dd>{pct(b.pollution)}</dd></div>
        {!!d.power && <div><dt>{t(d.power < 0 ? 'Generates' : 'Power')}</dt><dd>{Math.abs(d.power).toLocaleString(document.documentElement.lang)} MW</dd></div>}{d.upkeep > 0 && <div><dt>{t('Upkeep')}</dt><dd>{number(d.upkeep, 2)}<small>{t('/day')}</small></dd></div>}
      </dl>
      {d.desc && <p className="desc">{t(d.desc)}</p>}
      <div className="acts"><button onClick={() => { const [x, z] = [b.x, b.z]; g.setCam('close'); g.goto(x, z, Math.max(30, Math.min(140, d.height * 1.6))) }}><Focus size={15} />{t('Visit')}</button><button className="danger" onClick={() => { if (s.mode === 'sandbox' || sure === b.id) g.demolish(); else setSure(b.id) }}><Trash2 size={15} />{t(sure === b.id && s.mode === 'campaign' ? 'Demolish for good?' : 'Demolish')}</button><button className="icon" aria-label={t('Close')} onClick={() => g.select(null)}><X size={16} /></button></div>
    </section>
  )
}

function Views({ g }: { g: Engine }) {
  const cam = useUI((u) => u.cam), campaign = useUI((u) => u.snap?.mode === 'campaign'), ov = useUI((u) => u.overlay), [open, setOpen] = useState(false), cur = OVERLAYS.find((o) => o.id === ov)!
  const V: [CamMode, string, typeof Box][] = [['iso', 'Isometric (F1)', Box], ['orbit', 'Free orbit (F2)', Orbit], ['close', 'Street level (F3)', Aperture], ['district', 'District (F4)', MapIcon]]
  return (
    <div className="views">
      {open && <div className="pick">{OVERLAYS.filter((o) => !campaign || o.id !== 'zones').map((o) => <button key={o.id} aria-pressed={o.id === ov} onClick={() => { g.setOverlay(o.id); setOpen(false) }}><o.icon size={14} />{t(o.name)}</button>)}</div>}
      {cur.ramp && <div className="legend"><b>{t(cur.name)}</b><i style={{ background: `linear-gradient(90deg, ${RAMPS[cur.ramp].map((c) => `rgb(${c.join()})`).join()})` }} /><span>{t(cur.lo!)}</span><span>{t(cur.hi!)}</span></div>}
      <div className="seg">
        <button data-g="overlays" data-tip-t={t('Data overlays')} aria-label={t('Data overlays')} aria-expanded={open} aria-pressed={ov !== 'none'} onClick={() => setOpen(!open)}><Eye size={17} /></button><hr />
        {V.map(([m, n, I]) => <button key={m} data-tip-t={t(n)} aria-label={t(n)} aria-pressed={cam === m} onClick={() => g.setCam(m)}><I size={17} /></button>)}
      </div>
    </div>
  )
}

/** Cost tag that trails the cursor while a tool is active. */
function CursorTag() {
  const hint = useUI((u) => u.hint), sandbox = useUI((u) => u.snap?.mode === 'sandbox'), ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const f = (e: PointerEvent) => { if (ref.current) ref.current.style.transform = `translate(${Math.min(e.clientX + 18, innerWidth - 240)}px, ${Math.min(e.clientY + 18, innerHeight - 60)}px)` }; addEventListener('pointermove', f); return () => removeEventListener('pointermove', f) }, [])
  return <div ref={ref} className={`tag ${hint ? '' : 'off'} ${hint?.ok ? '' : 'bad'}`}>{hint && <><span>{t(hint.text)}</span>{hint.cost > 0 && !sandbox && <b>{rp(hint.cost)}</b>}</>}</div>
}

function EventCard({ g, s }: { g: Engine; s: Snapshot }) {
  const e = s.event; if (!e) return null
  return <div className="veil"><section className="event" role="dialog" aria-modal="true" aria-label={t(e.title)}><h2>{t(e.title)}</h2><p>{t(e.body)}</p><div>{e.choices.map((c, i) => <button key={c.label} autoFocus={i === 0} onClick={() => g.choose(i)}><b>{t(c.label)}</b><small>{t(c.effect)}</small></button>)}</div></section></div>
}

/** The outcome of an election, or of losing the council. */
function Ballot({ g, s }: { g: Engine; s: Snapshot }) {
  const r = s.office.result, [ready, setReady] = useState(false); useEffect(() => { if (!r) return; const h = setTimeout(() => setReady(true), 500); return () => { clearTimeout(h); setReady(false) } }, [r]); if (!r) return null
  const L = r.wards.length > 6 ? [...r.wards.slice(0, 3), ...r.wards.slice(-3)] : r.wards
  return <div className="veil"><section className="event ballot" role="dialog" aria-modal="true" aria-label={t('Election result')}>
    <h2>{t(r.won ? 'You are re-elected' : r.by === 'council' ? 'The council removes you' : 'You lost the election')}</h2>
    <p>{t(r.won ? 'Term {0} begins. People are used to a better city now, and expect a little more.' : r.by === 'council' ? 'Support stayed below 20% for weeks. The council has voted you out before the election.' : 'More than half the city wanted someone else at this desk.', r.term + 1)}</p>
    <div className="share"><b className={r.won ? 'good' : 'bad'}>{number(Math.floor(r.share * 1000) / 10, 1)}%</b><i><i style={{ width: `${r.share * 100}%` }} /></i></div>
    <h4>{t('Strongest and weakest kelurahan')}</h4><dl className="kv">{L.map((w) => <div key={w.name}><dt>{w.name}</dt><dd className={w.vote < 0.5 ? 'bad' : 'good'}>{pct(w.vote)}</dd></div>)}</dl>
    <div>{r.won ? <button disabled={!ready} onClick={() => g.carryOn()}><b>{t('Start term {0}', r.term + 1)}</b></button> : <>
      {r.by === 'vote' && <button disabled={!ready} onClick={() => void g.retry()}><b>{t('Try again')}</b><small>{t('Back to the start of the election season')}</small></button>}
      <button disabled={!ready} onClick={() => void g.newGame('campaign')}><b>{t('New campaign')}</b><small>{t('Start over in the same area')}</small></button><button disabled={!ready} onClick={() => void g.toMenu()}><b>{t('Main menu')}</b></button></>}</div>
  </section></div>
}

/** The lesson in progress, pointing at the button it needs. */
function Guide({ g }: { g: Engine }) {
  const n = useUI((u) => u.guide), step = STEPS[n]
  useEffect(() => { if (!step?.mark) return; const m = step.mark, on = () => document.querySelectorAll(`[data-g="${m}"]`).forEach((e) => e.classList.add('mark')); on(); const h = setInterval(on, 400); return () => { clearInterval(h); document.querySelectorAll('.mark').forEach((e) => e.classList.remove('mark')) } }, [step])
  if (!step) return null; const last = n === STEPS.length - 1
  return <section className="guide" role="status"><small className="dim">{t('Lesson {0} of {1}', n + 1, STEPS.length)}</small><h3>{t(step.title)}</h3><p>{t(step.text)}</p><div>{last ? <button className="primary" onClick={() => g.teach(-1)}>{t('Start governing')}</button> : <><button onClick={() => g.teach(n + 1)}>{t('Next')}</button><button className="icon" onClick={() => g.teach(-1)}>{t('Skip the lessons')}</button></>}</div></section>
}

export function Hud({ g }: { g: Engine }) {
  const s = useUI((u) => u.snap), photo = useUI((u) => u.photo); useUI((u) => u.lang); if (!s) return null
  if (photo) return <button className="unphoto" onClick={() => useUI.getState().set({ photo: false })}>{t('Show interface')} <kbd>P</kbd></button>
  return <div className="hud"><TopBar g={g} s={s} />{s.mode === 'sandbox' && <Toolbar g={g} s={s} />}<Side g={g} s={s} /><Inspector g={g} s={s} /><Views g={g} /><CursorTag /><Guide g={g} /><EventCard g={g} s={s} /><Ballot g={g} s={s} /></div>
}
