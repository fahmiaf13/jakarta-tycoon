import type { Simulation } from './simulation'

/** What a policy or a passing situation does to the city. Factors multiply, `happy` and `cost` add up. */
export interface Effect {
  /** vehicles on the road */ traffic?: number
  /** riders on all lines, and on the busway alone */ riders?: number; bus?: number
  /** happiness of every home */ happy?: number
  /** air pollution */ air?: number
  /** rain the ground takes in */ soak?: number
  /** rubbish collected, which also keeps drains open */ waste?: number
  /** electricity available */ power?: number
  /** income from shops and offices */ trade?: number
  /** Rp billion a day; negative earns money */ cost?: (s: Simulation) => number
}
export interface Policy { id: string; name: string; desc: string; gain: string; pain: string; fx: Effect }
/** A situation that lasts a number of days. */
export interface Spell { name: string; until: number; fx: Omit<Effect, 'cost'> }
export const MAX_POLICIES = 3, POLICY_FEE = 20

export const POLICIES: Policy[] = [
  { id: 'oddeven', name: 'Odd-even plates', desc: 'Cars may use main roads only on days that match their plate number.', gain: '15% fewer vehicles, 8% more transit riders', pain: 'Happiness falls a little', fx: { traffic: 0.85, riders: 1.08, happy: -0.012 } },
  { id: 'pricing', name: 'Road pricing', desc: 'Electronic tolls on the busiest streets.', gain: 'Earns money, 10% fewer vehicles', pain: 'Happiness falls', fx: { traffic: 0.9, happy: -0.022, cost: (s) => -s.stats.pop * 0.000022 } },
  { id: 'freebus', name: 'Free TransJakarta', desc: 'Nobody pays on the busway.', gain: '35% more busway riders, happier homes', pain: 'The city pays every fare', fx: { bus: 1.35, happy: 0.01, cost: (s) => 0.4 + s.transit.brtRiders * 0.00024 } },
  { id: 'carfree', name: 'Car Free Day', desc: 'Main roads close to cars every seventh day.', gain: 'Happier homes, cleaner air', pain: 'Shops and offices earn 4% less', fx: { happy: 0.016, air: 0.96, trade: 0.96, cost: () => 0.2 } },
  { id: 'wells', name: 'Infiltration wells', desc: 'Every block digs wells that let rain into the ground.', gain: 'The ground takes in 30% more rain', pain: 'Upkeep in every district', fx: { soak: 1.3, cost: (s) => 0.6 + s.stats.pop * 0.000009 } },
  { id: 'orange', name: 'Orange troops', desc: 'Crews clear rubbish from streets, rivers and drains every day.', gain: '25% better waste collection, drains stay open', pain: 'Daily wages', fx: { waste: 1.25, cost: (s) => 0.5 + s.stats.pop * 0.000008 } },
  { id: 'emission', name: 'Emission tests', desc: 'Vehicles and factories that fail stay off.', gain: '18% less air pollution', pain: 'Happiness falls a little', fx: { air: 0.82, traffic: 0.97, happy: -0.008, cost: () => 0.4 } },
  { id: 'smartcard', name: 'Jakarta Smart Card', desc: 'School and health costs covered for families who need it.', gain: 'Much happier homes', pain: 'The most expensive programme', fx: { happy: 0.03, cost: (s) => s.stats.pop * 0.000026 } },
]
/** Everything in force right now, as one effect. */
export function combined(s: Simulation) {
  const o = { traffic: 1, riders: 1, bus: 1, happy: 0, air: 1, soak: 1, waste: 1, power: 1, trade: 1, cost: 0 }
  const add = (f: Effect) => { o.traffic *= f.traffic ?? 1; o.riders *= f.riders ?? 1; o.bus *= f.bus ?? 1; o.happy += f.happy ?? 0; o.air *= f.air ?? 1; o.soak *= f.soak ?? 1; o.waste *= f.waste ?? 1; o.power *= f.power ?? 1; o.trade *= f.trade ?? 1; o.cost += f.cost?.(s) ?? 0 }
  for (const p of POLICIES) if (s.policies.includes(p.id)) add(p.fx); for (const p of s.spells) add(p.fx); if (s.policies.includes('carfree') && s.day % 7 === 6) o.traffic *= 0.5; return o
}
