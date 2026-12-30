'use no memo' // the compiler would keep t('…') results after the language changes; see core/lang.ts
import { useEffect, useRef, useState, type CSSProperties, useMemo } from 'react'
import { Aperture, Bell, Box, Bus, CircleCheck, CloudLightning, CloudRain, CloudSun, Cloudy, Eye, FastForward, Flame, Focus, Frown, Gauge, HardHat, Inbox, Info, Landmark, Map as MapIcon, MapPin, MapPinned, Meh, Menu, Orbit, Pause, Play, Smile, StepForward, Sun, Target, Scale, Trash2, TriangleAlert, Undo2, Users, Vote, Volume2, VolumeX, Wallet, X } from 'lucide-react'
import type { Engine } from '../engine'
import type { CamMode } from '../input/camera'
import { RAMPS } from '../render/overlay'
import { DEFS } from '../world/catalog'
import { SKY_NAMES } from '../sim/weather'
import { useUI, type Snapshot } from './store'
import { AREAS } from '../world/areas'
import { number, t } from '../core/lang'
import { MAX_POLICIES, POLICIES, POLICY_FEE } from '../sim/policy'
import { DEPTS, FUND_MAX, FUND_MIN, MAX_FOCUS } from '../sim/govern'
import { STEPS } from './guide'
import { Ask, Projects, Reports } from './Cards'
import { Crest, Emblem } from './Emblem'
import { CITY_LOOK, DEPT_LOOK, DRAIN_LOOK, MISSION_LOOK, PARK_LOOK, POLICY_LOOK, SITE_LOOK, type Look } from './looks'
import { Pins } from './Pins'
import { DOZE, GROUPS, OVERLAYS, SELECT, sameTool } from './catalogue'
import { clock, date, delta, int, pct, rp } from './format'

const SKY = { sunny: Sun, cloudy: Cloudy, light: CloudRain, heavy: CloudRain, storm: CloudLightning }
const tone = (v: number) => (v > 0.6 ? 'good' : v > 0.42 ? 'mid' : 'bad')

function TopBar({ g, s }: { g: Engine; s: Snapshot }) {
  const sound = useUI((u) => u.sound), Sky = SKY[s.sky] ?? CloudSun, net = s.stats.income - s.stats.expense
  return (
    <header className="top">
      <div className="brand"><Crest /><b>{AREAS[s.area].name}</b><span>{date(s.day)}</span></div>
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

/** A department's sign beside its name, in its colour. */
const Sign = ({ k }: { k: Look }) => <k.icon size={14} color={k.c} aria-hidden="true" />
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
      <div className="head"><Emblem look={MISSION_LOOK[s.missionId] ?? CITY_LOOK} size={42} /><div><small className="dim">{t('Mission {0} of {1}', s.mission + 1, s.missions)}</small><h3>{t(s.missionTitle)}</h3></div></div><p>{t(s.brief)}</p>
      <ul className="goals">{s.goals.map((x) => <li key={x.text} className={x.done ? 'done' : ''}><span>{t(x.text)}</span><b>{int(x.now)}{x.pct && '%'} <small>{x.below ? t('max') + ' ' : '/ '}{int(x.target)}{x.pct && '%'}</small></b><Bar v={x.below ? (x.done ? 1 : x.target / Math.max(x.now, 0.01)) : x.now / x.target} /></li>)}</ul>
      <p className="hint">{t(s.hint)}</p>
      <div className="foot"><span>{t('Reward {0}', rp(s.reward))}</span>{s.focus && <button data-g="show" onClick={() => g.goto(s.focus![0], s.focus![1])}><Target size={14} />{t('Show me')}</button>}</div>
    </div>
  )
}

function City({ g, s }: { g: Engine; s: Snapshot }) {
  const v = s.stats, D = [['Homes', v.demand.R, 'rgb(64 178 92)'], ['Shops', v.demand.C, 'rgb(58 136 224)'], ['Industry', v.demand.I, 'rgb(222 168 44)'], ['Offices', v.demand.O, 'rgb(44 190 196)']] as const, H = s.history
  const C = [['Health', v.cov.health, DEPT_LOOK.health], ['Education', v.cov.education, DEPT_LOOK.education], ['Safety', v.cov.police, DEPT_LOOK.police], ['Fire cover', v.cov.fire, DEPT_LOOK.fire], ['Parks', v.cov.park, PARK_LOOK], ['Waste', v.cov.waste, DEPT_LOOK.waste]] as const
  return (
    <div className="pad">
      {s.mode === 'sandbox' && <><h4>{t('Demand')}</h4><dl className="bars">{D.map(([n, q, c]) => <div key={n}><dt>{t(n)}</dt><dd><Bar v={q} c={c} /></dd></div>)}</dl></>}
      {s.ruins.length > 0 && <><h4>{t('Burnt plots: {0}', s.ruins.length)}</h4><ul className="ruins">{s.ruins.map((r) => <li key={r.id}><button onClick={() => g.goto(r.x, r.z, 160)}><b>{t(r.name)}</b><small>{r.place}</small></button><button disabled={s.money < r.cost} onClick={() => g.rebuild(r.id)}>{t('Rebuild')} <small>{rp(r.cost)}</small></button></li>)}</ul></>}
      <h4>{t('Service coverage')}</h4><dl className="bars">{C.map(([n, q, k]) => <div key={n}><dt><Sign k={k} />{t(n)}</dt><dd><Bar v={q} c={k.c} /><b>{pct(q)}</b></dd></div>)}</dl>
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
        {DEPTS.map((d) => { const q = s.depts.find((k) => k.id === d.id)!; return <label key={d.id} className="row fund"><span><Emblem look={DEPT_LOOK[d.id]} size={22} />{t(d.name)}</span><input type="range" min={FUND_MIN} max={FUND_MAX} step={0.1} value={q.fund} onChange={(e) => g.fund(d.id, +e.target.value)} /><b>{pct(q.fund)}</b><small className={q.grade < 0.95 ? 'bad' : q.grade > 1.02 ? 'good' : ''}>{t('Rp {0} billion a day, working at {1}', number(q.cost, 1), pct(q.grade))}{q.fund < 1 && <><br />{t(d.less)}</>}</small></label> })}</>}
      <h4>{t('Daily budget')} <small>{t('Rp billion')}</small></h4>
      <dl className="kv">{s.stats.books.map((b) => <div key={b.label}><dt>{t(b.label)}</dt><dd className={b.v < 0 ? 'neg' : ''}>{delta(b.v)}</dd></div>)}<div className="sum"><dt>{t('Net')}</dt><dd className={net < 0 ? 'bad' : 'good'}>{delta(net)}</dd></div></dl>
      {s.mode === 'campaign' && s.history.length > 2 && <><h4>{t('Treasury')}</h4><Spark d={s.history.map((h) => h.money)} label={t('Treasury over time')} /></>}
    </div>
  )
}

const WARD = [['Health', 'health', DEPT_LOOK.health], ['Education', 'education', DEPT_LOOK.education], ['Safety', 'police', DEPT_LOOK.police], ['Fire cover', 'fire', DEPT_LOOK.fire], ['Waste', 'waste', DEPT_LOOK.waste], ['Roads', 'road', DEPT_LOOK.works], ['Drains', 'drain', DRAIN_LOOK]] as const
function Wards({ g, s }: { g: Engine; s: Snapshot }) {
  const open = useUI((u) => u.ward), setOpen = (ward: string) => useUI.getState().set({ ward }), list = useRef<HTMLUListElement>(null), L = [...s.wards].sort((a, b) => Math.round(a.happy * 100) - Math.round(b.happy * 100) || a.name.localeCompare(b.name)), full = s.focusOn.length >= MAX_FOCUS
  useEffect(() => { list.current?.querySelector('[aria-expanded="true"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [open])
  return (
    <div className="pad">
      <p>{t('Unhappiest first. Up to {0} kelurahan can have priority: extra health, police, fire, cleaning and flood crews, taken from everywhere else.', MAX_FOCUS)}</p>
      <h4>{t('Priority: {0} of {1}', s.focusOn.length, MAX_FOCUS)}</h4>
      <ul className="wards" ref={list}>{L.map((w) => { const on = s.focusOn.includes(w.name), show = open === w.name, Face = w.happy > 0.6 ? Smile : w.happy > 0.42 ? Meh : Frown; return (
        <li key={w.name} className={on ? 'on' : ''}>
          <button aria-expanded={show} onClick={() => { setOpen(show ? '' : w.name); if (!show) g.goto(w.x, w.z, 420) }}><Face size={22} className={tone(w.happy)} /><span><b>{w.name}</b><small>{int(w.pop)} {t('residents')}{w.issue && <> · <i>{t(w.issue)}</i></>}</small></span><em className={tone(w.happy)}>{pct(w.happy)}</em></button>
          {show && <div>
            <dl className="bars">{WARD.map(([n, k, l]) => <div key={k}><dt><Sign k={l} />{t(n)}</dt><dd><Bar v={w[k]} c={l.c} /><b>{pct(w[k])}</b></dd></div>)}</dl>
            <dl className="kv"><div><dt>{t('Would vote for you')}</dt><dd className={s.office.votes[w.name] < 0.5 ? 'bad' : ''}>{pct(s.office.votes[w.name] ?? 0)}</dd></div><div><dt>{t('Flooded days, last 30')}</dt><dd className={w.wet > 2 ? 'bad' : ''}>{w.wet}</dd></div><div><dt>{t('Air pollution')}</dt><dd>{pct(w.pollution)}</dd></div></dl>
            <div className="acts"><button onClick={() => g.goto(w.x, w.z, 260)}><Focus size={14} />{t('Visit')}</button><button aria-pressed={on} disabled={!on && full} onClick={() => g.prioritise(w.name)}>{t(on ? 'End priority' : 'Give priority')}</button></div>
            <b>{t('Ask for a building')}</b><Ask g={g} s={s} ward={w.name} />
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
      <ul className="policies">{POLICIES.map((p) => { const on = s.policies.includes(p.id); return <li key={p.id}><button role="switch" aria-checked={on} disabled={!on && full} onClick={() => g.policy(p.id)}><b><Emblem look={POLICY_LOOK[p.id] ?? CITY_LOOK} size={26} /><span>{t(p.name)}</span><i className="sw" /></b><span>{t(p.desc)}</span><small className="good">{t(p.gain)}</small><small className="mid">{t(p.pain)}</small></button></li> })}</ul>
    </div>
  )
}

const NEWS = { info: Info, good: CircleCheck, warn: TriangleAlert, bad: Flame }
function News({ g, s }: { g: Engine; s: Snapshot }) {
  if (!s.notes.length) return <div className="pad"><p className="dim">{t('Nothing to report yet. News from the districts lands here.')}</p></div>
  return <ul className="news">{s.notes.map((n) => { const I = NEWS[n.kind]; return <li key={n.id} className={n.kind}><I size={16} /><button disabled={!n.at} onClick={() => n.at && g.goto(n.at[0], n.at[1], 160)}><span>{t(n.text)}</span><small>{date(n.day)}</small></button></li> })}</ul>
}

function Side({ g, s }: { g: Engine; s: Snapshot }) {
  const tab = useUI((u) => u.tab), setTab = (tab: string) => useUI.getState().set({ tab, hot: '' }); useEffect(() => { useUI.getState().set({ tab: 'mission', ward: '', pin: '', hot: '' }) }, [])
  const T = [['mission', s.mode === 'sandbox' ? 'Sandbox' : 'Mission', Target], ['city', 'City', Landmark], ...(s.mode === 'campaign' ? [['works', 'Projects', HardHat] as const, ['desk', 'Reports', Inbox] as const, ['wards', 'Kelurahan', MapPin] as const] : []), ['budget', 'Budget', Wallet], ['policy', 'Policy', Scale], ['news', 'News', Bell]] as const, waiting = s.desk.reports.filter((r) => !r.left).length
  return (
    <aside className="side">
      <div className="tabs" role="tablist">{T.map(([id, n, I]) => <button key={id} data-g={'tab-' + id} role="tab" aria-selected={tab === id} aria-label={t(n)} data-tip={tab === id ? undefined : t(n)} onClick={() => setTab(tab === id ? '' : id)}><I size={16} />{tab === id && t(n)}{id === 'desk' && tab !== id && waiting > 0 && <sup>{waiting}</sup>}</button>)}</div>
      {tab && <div key={tab} className="body" role="tabpanel">{tab === 'mission' ? <Mission g={g} s={s} /> : tab === 'city' ? <City g={g} s={s} /> : tab === 'works' ? (s.mode === 'campaign' ? <Projects g={g} s={s} /> : null) : tab === 'desk' ? (s.mode === 'campaign' ? <Reports g={g} s={s} /> : null) : tab === 'wards' ? (s.mode === 'campaign' ? <Wards g={g} s={s} /> : null) : tab === 'budget' ? <Budget g={g} s={s} /> : tab === 'policy' ? <Policy g={g} s={s} /> : <News g={g} s={s} />}</div>}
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
      <div className="who">{SITE_LOOK[b.def] && <Emblem look={SITE_LOOK[b.def]} size={38} />}<h2>{b.title || t(d.name)}</h2><p>{b.title ? `${t(d.name)}, ${b.place}` : b.place}</p><span className={status === t('Operating') ? 'good' : b.prog < 1 ? 'mid' : 'bad'}>{status}</span></div>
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
  const pins = useUI((u) => u.pins), cam = useUI((u) => u.cam), campaign = useUI((u) => u.snap?.mode === 'campaign'), ov = useUI((u) => u.overlay), [open, setOpen] = useState(false), cur = OVERLAYS.find((o) => o.id === ov)!
  const V: [CamMode, string, typeof Box][] = [['iso', 'Isometric (F1)', Box], ['orbit', 'Free orbit (F2)', Orbit], ['close', 'Street level (F3)', Aperture], ['district', 'District (F4)', MapIcon]]
  return (
    <div className="views">
      {open && <div className="pick">{OVERLAYS.filter((o) => !campaign || o.id !== 'zones').map((o) => <button key={o.id} aria-pressed={o.id === ov} onClick={() => { g.setOverlay(o.id); setOpen(false) }}><o.icon size={14} />{t(o.name)}</button>)}</div>}
      {cur.ramp && <div className="legend"><b>{t(cur.name)}</b><i style={{ background: `linear-gradient(90deg, ${RAMPS[cur.ramp].map((c) => `rgb(${c.join()})`).join()})` }} /><span>{t(cur.lo!)}</span><span>{t(cur.hi!)}</span></div>}
      <div className="seg">
        <button data-g="overlays" data-tip-t={t('Data overlays')} aria-label={t('Data overlays')} aria-expanded={open} aria-pressed={ov !== 'none'} onClick={() => setOpen(!open)}><Eye size={17} /></button>{campaign && <button data-tip-t={t('Signs on the map')} aria-label={t('Signs on the map')} aria-pressed={pins} onClick={() => useUI.getState().set({ pins: !pins, pin: '' })}><MapPinned size={17} /></button>}<hr />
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
  return <div className="hud">{s.mode === 'campaign' && <Pins g={g} s={s} />}<TopBar g={g} s={s} />{s.mode === 'sandbox' && <Toolbar g={g} s={s} />}<Side g={g} s={s} /><Inspector g={g} s={s} /><Views g={g} /><CursorTag /><Guide g={g} /><EventCard g={g} s={s} /><Ballot g={g} s={s} /></div>
}
