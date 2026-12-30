import { Bike, Briefcase, BusFront, CarFront, Construction, Droplets, Factory, Fence, Flame, GraduationCap, Heart, Home, Hospital, IdCard, Landmark, MoonStar, Receipt, Recycle, School, Shield, Shovel, Siren, Stethoscope, Store, Thermometer, TrafficCone, TrainFront, Trash2, Trees, Waves, Waypoints, Wind, Wrench, Zap, type LucideIcon } from 'lucide-react'
import type { Kind } from '../sim/desk'
import type { Dept } from '../sim/govern'
import type { Work } from '../sim/projects'

/** The crest a department signs with: its colour and its sign. */
export interface Look { c: string; icon: LucideIcon }
const C = { health: '#ef7d78', education: '#7fb0f2', police: '#a5a4ef', fire: '#f39a55', waste: '#8cc474', transit: '#4fc3bd', flood: '#62bdee', works: '#d9b36a', park: '#79cf8b', people: '#dc9ad0', power: '#efd253' }
const look = (c: keyof typeof C, icon: LucideIcon): Look => ({ c: C[c], icon })

export const DEPT_LOOK: Record<Dept, Look> = { health: look('health', Stethoscope), education: look('education', GraduationCap), police: look('police', Shield), fire: look('fire', Flame), waste: look('waste', Recycle), transit: look('transit', BusFront), flood: look('flood', Waves), works: look('works', Wrench) }
export const PARK_LOOK = look('park', Trees), DRAIN_LOOK = look('flood', Waypoints)
export const SITE_LOOK: Record<string, Look> = {
  puskesmas: look('health', Stethoscope), hospital: look('health', Hospital), school: look('education', School), university: look('education', GraduationCap), police: look('police', Shield), fire: look('fire', Flame), waste: look('waste', Recycle),
  park: PARK_LOOK, pasar: look('people', Store), musholla: look('people', MoonStar), pump: look('flood', Droplets), pond: look('flood', Waves), powerplant: look('power', Zap), waterplant: look('flood', Droplets),
}
export const CITY_LOOK: Look = look('works', Landmark)
export const WORK_LOOK: Record<Work, Look> = { busway: look('transit', BusFront), rail: look('transit', TrainFront), drain: DRAIN_LOOK, river: look('flood', Fence), sea: look('flood', Waves), widen: look('works', Construction) }
export const REPORT_LOOK: Record<Kind, Look> = { flood: look('flood', Waves), road: look('works', TrafficCone), drain: DRAIN_LOOK, rubbish: look('waste', Trash2), crime: look('police', Siren), sick: look('health', Thermometer) }
export const POLICY_LOOK: Record<string, Look> = { oddeven: look('works', CarFront), pricing: look('power', Receipt), freebus: look('transit', BusFront), carfree: look('park', Bike), wells: look('flood', Droplets), orange: look('fire', Shovel), emission: look('waste', Wind), smartcard: look('education', IdCard) }
export const MISSION_LOOK: Record<string, Look> = {
  corridor: WORK_LOOK.busway, dry: look('flood', Waves), housing: look('fire', Home), link: WORK_LOOK.rail, industry: look('works', Factory), people: look('people', Heart), bay: look('flood', Waves), work: look('works', Briefcase), breathe: PARK_LOOK,
  'term2-ride': WORK_LOOK.busway, 'term2-dry': look('flood', Waves), 'term2-green': PARK_LOOK, 'term2-safe': look('police', Shield), 'term2-legacy': CITY_LOOK,
}

/** Width of the view, in world units, that shows a crew at work. */
export const SCENE = 48
