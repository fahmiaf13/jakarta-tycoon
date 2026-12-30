/** Everything the player can place, plus every building that zoning can grow. Money is in Rp billion (miliar). */
export type Cat = 'health' | 'education' | 'safety' | 'parks' | 'utility' | 'flood' | 'faith' | 'landmark' | 'grown'
export interface BDef {
  id: string; name: string; cat: Cat; model: string; w: number; h: number; variants: number
  cost: number; upkeep: number; desc: string
  pop?: number; jobs?: number; power?: number; water?: number; pollution?: number
  /** service coverage radius in cells and strength */
  cover?: { kind: Cover; r: number; s: number }[]
  unlock?: number; land?: number; height: number
}
export type Cover = 'health' | 'education' | 'police' | 'fire' | 'park' | 'waste' | 'faith'
export const COVERS: Cover[] = ['health', 'education', 'police', 'fire', 'park', 'waste', 'faith']

const g = (id: string, name: string, model: string, w: number, variants: number, height: number, pop: number, jobs: number, power: number, water: number, pollution = 0): BDef => ({ id, name, cat: 'grown', model, w, h: w, variants, cost: 0, upkeep: 0, desc: '', pop, jobs, power, water, pollution, height })
const s = (id: string, name: string, cat: Cat, model: string, w: number, h: number, cost: number, upkeep: number, height: number, desc: string, o: Partial<BDef> = {}): BDef => ({ id, name, cat, model, w, h, variants: 1, cost, upkeep, desc, height, ...o })

const list: BDef[] = [
  g('kampung', 'Rumah Kampung', 'kampung', 1, 8, 9, 34, 3, 0.06, 0.06), g('perumahan', 'Rumah Cluster', 'perumahan', 1, 6, 9, 10, 0, 0.05, 0.04), g('kos', 'Rumah Kos', 'kos', 1, 4, 16, 62, 2, 0.12, 0.12), g('rusun', 'Rusunawa', 'rusun', 2, 3, 40, 720, 14, 0.9, 1), g('apartment', 'Menara Apartemen', 'apartment', 2, 5, 100, 1250, 40, 1.8, 1.7),
  g('ruko', 'Ruko', 'ruko', 1, 8, 16, 10, 14, 0.12, 0.06), g('foodcourt', 'Pujasera', 'foodcourt', 1, 2, 5, 0, 8, 0.05, 0.06), g('minimart', 'Minimarket', 'minimart', 1, 3, 7, 0, 6, 0.09, 0.02), g('mall', 'Pusat Perbelanjaan', 'mall', 3, 3, 30, 0, 400, 4.5, 2.2), g('hotel', 'Hotel Bintang Lima', 'hotel', 2, 3, 100, 0, 180, 2.4, 2.2),
  g('office', 'Kantor', 'office', 1, 6, 28, 0, 36, 0.3, 0.1), g('officeL', 'Gedung Perkantoran', 'officeL', 2, 4, 60, 0, 250, 1.8, 0.6), g('tower', 'Pencakar Langit', 'tower', 2, 8, 180, 0, 820, 5, 1.6),
  g('workshop', 'Bengkel & Konveksi', 'workshop', 1, 3, 8, 0, 14, 0.18, 0.08, 0.35), g('warehouse', 'Gudang Logistik', 'warehouse', 2, 4, 13, 0, 56, 0.5, 0.1, 0.4), g('factory', 'Pabrik', 'factory', 2, 3, 28, 0, 150, 2.2, 1.6, 1.4), g('containers', 'Depo Peti Kemas', 'containers', 2, 4, 20, 0, 44, 0.5, 0.05, 0.6),
  g('mixed', 'Superblok', 'mixed', 2, 4, 80, 560, 160, 1.9, 1.3), g('colonial', 'Gedung Kolonial', 'colonial', 1, 4, 14, 0, 12, 0.1, 0.05), g('nelayan', 'Kampung Nelayan', 'nelayan', 1, 4, 6, 22, 8, 0.03, 0.03),

  s('puskesmas', 'Puskesmas', 'health', 'puskesmas', 1, 1, 28, 0.05, 11, 'Community clinic. Keeps a neighbourhood healthy.', { cover: [{ kind: 'health', r: 9, s: 0.7 }], jobs: 30, power: 0.1, water: 0.1 }),
  s('hospital', 'RSUD Hospital', 'health', 'hospital', 3, 2, 240, 0.4, 40, 'Regional hospital. Wide health coverage, and ambulances that must beat the traffic to each call.', { cover: [{ kind: 'health', r: 22, s: 1 }], jobs: 150, power: 1.4, water: 1.2, unlock: 20000 }),
  s('school', 'Sekolah Negeri', 'education', 'school', 2, 2, 46, 0.09, 15, 'Public school. Raises education, which unlocks office demand.', { cover: [{ kind: 'education', r: 12, s: 0.7 }], jobs: 60, power: 0.2, water: 0.2 }),
  s('university', 'Universitas', 'education', 'university', 3, 3, 260, 0.38, 50, 'Campus. City-wide education and a strong boost to office demand.', { cover: [{ kind: 'education', r: 30, s: 1 }], jobs: 140, power: 1.1, water: 0.7, unlock: 30000 }),
  s('police', 'Polsek', 'safety', 'police', 2, 1, 52, 0.1, 24, 'Police station. Lowers crime and sends patrols, protecting land value and happiness.', { cover: [{ kind: 'police', r: 15, s: 0.9 }], jobs: 70, power: 0.2, water: 0.1 }),
  s('fire', 'Pos Damkar', 'safety', 'fire', 2, 1, 58, 0.11, 24, 'Fire station. Engines drive through live traffic to put out fires.', { cover: [{ kind: 'fire', r: 15, s: 0.9 }], jobs: 60, power: 0.2, water: 0.3 }),
  s('park', 'Taman Kota', 'parks', 'park', 1, 1, 7, 0.01, 6, 'Pocket park. Lifts happiness and land value, absorbs a little rain.', { variants: 4, cover: [{ kind: 'park', r: 7, s: 0.6 }] }),
  s('musholla', 'Masjid Jami', 'faith', 'musholla', 1, 1, 18, 0.02, 18, 'Neighbourhood mosque. Strengthens community and happiness.', { variants: 3, cover: [{ kind: 'faith', r: 10, s: 0.8 }], power: 0.05, water: 0.05 }),
  s('pasar', 'Pasar Rakyat', 'faith', 'pasar', 2, 2, 54, 0.05, 10, 'Traditional market. Jobs, cheap food and a lift to nearby land value.', { variants: 2, cover: [{ kind: 'faith', r: 11, s: 0.6 }], jobs: 80, power: 0.3, water: 0.3 }),
  s('waste', 'TPS Terpadu', 'utility', 'waste', 2, 2, 62, 0.13, 16, 'Waste transfer station. Uncollected rubbish clogs drains and worsens floods.', { cover: [{ kind: 'waste', r: 26, s: 1 }], jobs: 90, pollution: 0.8, power: 0.2 }),
  s('powerplant', 'PLTGU Power Plant', 'utility', 'powerplant', 3, 3, 320, 0.5, 42, 'Gas-fired plant. +140 MW. Pollutes its surroundings.', { jobs: 180, power: -140, pollution: 2.4, water: 1 }),
  s('waterplant', 'IPA Water Works', 'utility', 'waterplant', 2, 2, 120, 0.2, 28, 'Water treatment. +90 ML/day of clean piped water.', { jobs: 60, power: 1.2, water: -90 }),
  s('pump', 'Pumping Station', 'flood', 'pump', 1, 1, 44, 0.08, 8, 'Lifts flood water within 7 cells into the nearest river or sea.', { jobs: 8, power: 0.8 }),
  s('pond', 'Retention Pond', 'flood', 'pond', 2, 2, 36, 0.02, 3, 'Waduk. Stores storm water from the surrounding 6 cells and drains it slowly.', { cover: [{ kind: 'park', r: 6, s: 0.4 }] }),

  s('monas', 'Monumen Nasional', 'landmark', 'monas', 5, 5, 900, 0.3, 128, 'The nation’s flame, 132 m above Merdeka Square.', { cover: [{ kind: 'park', r: 20, s: 1 }], jobs: 60 }),
  s('bundaran', 'Bundaran HI', 'landmark', 'bundaran', 3, 3, 300, 0.1, 30, 'Selamat Datang monument and fountain.', { cover: [{ kind: 'park', r: 14, s: 0.8 }] }),
  s('gbk', 'Gelora Bung Karno', 'landmark', 'gbk', 8, 7, 1400, 0.6, 34, 'The great bowl of Senayan.', { cover: [{ kind: 'park', r: 18, s: 0.8 }], jobs: 300, power: 1.5 }),
  s('jis', 'Jakarta International Stadium', 'landmark', 'jis', 8, 7, 1700, 0.7, 53, 'Retractable-roof arena on the north shore.', { cover: [{ kind: 'park', r: 18, s: 0.8 }], jobs: 300, power: 1.8 }),
  s('istiqlal', 'Masjid Istiqlal', 'landmark', 'istiqlal', 4, 4, 800, 0.2, 60, 'The largest mosque in Southeast Asia.', { cover: [{ kind: 'faith', r: 26, s: 1 }], jobs: 80 }),
  s('cathedral', 'Katedral Jakarta', 'landmark', 'cathedral', 2, 2, 300, 0.1, 54, 'Neo-gothic spires facing Istiqlal.', { cover: [{ kind: 'faith', r: 16, s: 1 }], jobs: 20 }),
  s('fatahillah', 'Museum Fatahillah', 'landmark', 'fatahillah', 4, 3, 420, 0.12, 28, 'Batavia’s old city hall and square.', { cover: [{ kind: 'park', r: 14, s: 0.8 }], jobs: 60 }),
  s('dpr', 'Gedung DPR/MPR', 'landmark', 'dpr', 4, 3, 700, 0.3, 30, 'Parliament under its folded green wings.', { cover: [{ kind: 'park', r: 10, s: 0.5 }], jobs: 300, power: 1 }),
]
export const DEFS: Record<string, BDef> = Object.fromEntries(list.map((d) => [d.id, d]))
export const DEF_LIST = list
