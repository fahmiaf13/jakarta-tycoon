'use no memo' // the compiler would keep t('…') results after the language changes; see core/lang.ts
import type { ReactNode } from 'react'
import { Check, Eye, Focus, Lock, MapPinned, RefreshCw, Users, X } from 'lucide-react'
import type { Engine } from '../engine'
import { number, t } from '../core/lang'
import { DEFS } from '../world/catalog'
import { MAX_WORKS } from '../sim/projects'
import { CREWS, HIRE, KINDS, MAX_CREWS, WAGE } from '../sim/desk'
import { FACILITIES } from '../sim/facilities'
import { Emblem } from './Emblem'
import { REPORT_LOOK, SITE_LOOK, WORK_LOOK, type Look } from './looks'
import { useUI, type Snapshot } from './store'
import { int, rp } from './format'

interface P<T> { g: Engine; s: Snapshot; p: T }
const SEV = ['', 'New', 'Urgent', 'Critical']
const Bar = ({ v }: { v: number }) => <i className="bar"><i style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></i>
/** One matter on the desk. Pointing at it makes its crest on the map jump. */
function Card({ id, look, title, tag, sub, on, need, sev, children }: { id: string; look: Look; title: string; tag?: string; sub?: string; on?: boolean; need?: boolean; sev?: number; children: ReactNode }) {
  const set = useUI((u) => u.set)
  return <li className={on ? 'on' : ''} data-need={need || undefined} data-sev={sev} onPointerEnter={() => set({ hot: id })} onPointerLeave={() => set({ hot: '' })}><Emblem look={look} /><div><b>{title}{tag && <em>{tag}</em>}</b>{sub && <small>{sub}</small>}</div>{children}</li>
}
const Show = ({ g, s, id, tip }: { g: Engine; s: Snapshot; id: number; tip: string }) => <button className="icon" aria-label={t(tip)} title={t(tip)} aria-pressed={s.route === id} onClick={() => g.showRoute(id)}><Eye size={15} /></button>

export function WorkCard({ g, s, p }: P<Snapshot['projects'][number]>) {
  if (p.active) return <Card id={'w' + p.id} look={WORK_LOOK[p.kind]} title={t(p.title)} sub={t('{0} days left', p.left)} on><Bar v={1 - p.left / p.days} /><div className="acts"><Show g={g} s={s} id={p.id} tip="Show the route" /></div></Card>
  return <Card id={'w' + p.id} look={WORK_LOOK[p.kind]} title={t(p.title)} tag={p.needed ? t('Mission') : undefined} sub={`${rp(p.cost)} · ${t('{0} days', p.days)}`} need={p.needed}><p>{t(p.gain)}</p>
    <div className="acts"><Show g={g} s={s} id={p.id} tip="Show the route" /><button onClick={() => g.reject(p.id)}><X size={14} />{t('Reject')}</button><button className="yes" disabled={s.projects.filter((q) => q.active).length >= MAX_WORKS || s.money < p.cost} onClick={() => g.approve(p.id)}><Check size={14} />{t('Approve')}</button></div></Card>
}
export function SiteCard({ g, s, p }: P<Snapshot['sites'][number]>) {
  return <Card id={'s' + p.id} look={SITE_LOOK[p.def]} title={t(DEFS[p.def].name)} tag={p.needed ? t('Mission') : p.asked ? t('You asked') : undefined} sub={`${p.place} · ${rp(p.cost)}`} need={p.needed}><p>{t(p.gain)}.{p.clear > 0 && <span className="bad"> {t('Buildings cleared: {0}, with {1} residents and {2} jobs.', p.clear, int(p.moved), int(p.jobs))}</span>}</p>
    <div className="acts"><Show g={g} s={s} id={p.id} tip="Show the plot" /><button className="icon" aria-label={t('Other plot')} title={t('Other plot')} onClick={() => g.otherSite(p.id)}><RefreshCw size={14} /></button><button onClick={() => g.rejectSite(p.id)}><X size={14} />{t('Reject')}</button><button className="yes" disabled={s.money < p.cost} onClick={() => g.approveSite(p.id)}><Check size={14} />{t('Approve')}</button></div></Card>
}
export function ReportCard({ g, s, p }: P<Snapshot['desk']['reports'][number]>) {
  const k = KINDS[p.kind], none = s.desk.busy >= s.desk.crews
  return <Card id={'r' + p.id} look={REPORT_LOOK[p.kind]} title={t(k.title)} tag={p.left ? t('{0} days left', p.left) : t(SEV[p.sev])} sub={p.left ? p.ward : `${p.ward} · ${rp(p.cost)}, ${t('{0} days', p.days)}`} on={p.left > 0} sev={p.sev}><p>{t(k.text)}</p>
    <div className="acts"><button className="icon" aria-label={t('Visit')} title={t('Visit')} disabled={!p.at} onClick={() => p.at && g.goto(p.at[0], p.at[1], 260)}><Focus size={14} /></button>{p.left ? <button onClick={() => g.sendCrew(p.id)}>{t('Call the crew back')}</button> : <button className="yes" disabled={none || s.money < p.cost} onClick={() => g.sendCrew(p.id)}><Users size={14} />{t(none ? 'Every crew is out' : 'Send a crew')}</button>}</div></Card>
}

/** Asks the departments for a public building, here or wherever it helps most. */
export function Ask({ g, s, ward = '' }: { g: Engine; s: Snapshot; ward?: string }) {
  const L = ward ? FACILITIES.filter((f) => !['university', 'powerplant', 'waterplant'].includes(f)) : FACILITIES
  return <div className="ask" role="group" aria-label={t('Ask for a building')}>{L.map((f) => { const need = DEFS[f].unlock ?? 0, locked = s.stats.pop < need; return <button key={f} disabled={locked} title={locked ? t('Unlocks at {0} residents', int(need)) : t(DEFS[f].desc)} onClick={() => g.askSite(f, ward)}><Emblem look={SITE_LOOK[f]} size={28} /><span>{t(DEFS[f].name)}</span><small>{locked ? <Lock size={11} /> : rp(DEFS[f].cost)}</small></button> })}</div>
}
export function Projects({ g, s }: { g: Engine; s: Snapshot }) {
  const on = s.projects.filter((p) => p.active), L = s.projects.filter((p) => !p.active).sort((a, b) => Number(b.needed) - Number(a.needed))
  return (
    <div className="pad projects">
      <h4>{t('Being built: {0} of {1}', on.length, MAX_WORKS)}</h4>
      <ul className="reports">{on.map((p) => <WorkCard key={p.id} g={g} s={s} p={p} />)}{s.rising.map((b) => <Card key={'b' + b.id} id={'b' + b.id} look={SITE_LOOK[b.def]} title={t(DEFS[b.def].name)} sub={b.place} on><Bar v={b.prog} /></Card>)}</ul>
      <h4>{t('Public works')}</h4>
      <p className="note">{t('Streets are slower while they are being dug up. After a no, that place is left alone for a while.')}</p>
      {!L.length && <p className="dim">{t('Nothing on the table. The departments are drawing.')}</p>}
      <ul className="reports">{L.map((p) => <WorkCard key={p.id} g={g} s={s} p={p} />)}</ul>
      <h4>{t('Public buildings')}</h4>
      <p className="note">{t('If homes stand on the plot, the kelurahan will remember on election day.')}</p>
      <ul className="reports">{[...s.sites].sort((a, b) => Number(b.asked) - Number(a.asked) || Number(b.needed) - Number(a.needed)).map((p) => <SiteCard key={p.id} g={g} s={s} p={p} />)}</ul>
      <h4>{t('Ask for a building')}</h4><p className="note">{t('The department looks for the plot that helps most people.')}</p>
      <Ask g={g} s={s} />
    </div>
  )
}
export function Reports({ g, s }: { g: Engine; s: Snapshot }) {
  const d = s.desk, L = [...d.reports].sort((a, b) => Number(a.left > 0) - Number(b.left > 0) || b.sev - a.sev || a.id - b.id)
  return (
    <div className="pad">
      <h4>{t('Crews at work: {0} of {1}', d.busy, d.crews)}</h4>
      <div className="team" aria-hidden="true">{Array.from({ length: MAX_CREWS }, (_, i) => <i key={i} className={i < d.busy ? 'busy' : i < d.crews ? 'free' : ''}><Users size={16} /></i>)}</div>
      <div className="crews"><button disabled={d.crews >= MAX_CREWS || s.money < HIRE} onClick={() => g.staff(1)}>{t('Hire a crew')} <small>{rp(HIRE)}</small></button><button disabled={d.crews <= CREWS || d.busy >= d.crews} onClick={() => g.staff(-1)}>{t('Let one go')}</button></div>
      <p className="note">{t('An extra crew also costs Rp {0} billion a day. A report left alone gets worse every 12 days, and costs more to settle.', number(WAGE, 1))}</p>
      {!L.length && <p className="dim"><MapPinned size={14} /> {t('No open reports. Enjoy the quiet.')}</p>}
      <ul className="reports">{L.map((r) => <ReportCard key={r.id} g={g} s={s} p={r} />)}</ul>
    </div>
  )
}
