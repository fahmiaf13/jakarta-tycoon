/** World grid. One cell is a 20 m × 20 m lot; the map is 2.56 km on a side. */
export const N = 128
export const CELL = 20
export const HALF = (N * CELL) / 2
export const NN = N * N

export const idx = (x: number, z: number) => z * N + x
export const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < N && z < N
export const wx = (x: number) => (x + 0.5) * CELL - HALF
export const wz = wx
export const cellOf = (w: number) => Math.floor((w + HALF) / CELL)

/** Direction index: 0 north (−z), 1 east (+x), 2 south (+z), 3 west (−x). */
export const DX = [0, 1, 0, -1]
export const DZ = [-1, 0, 1, 0]
export const opp = (d: number) => (d + 2) & 3

export const Terrain = { Land: 0, River: 1, Sea: 2 } as const

export const Road = { None: 0, Local: 1, Collector: 2, Arterial: 3, Highway: 4, OneWay: 5 } as const
export const Rail = { None: 0, MRT: 1, LRT: 2, KRL: 3 } as const
export const Zone = { None: 0, Residential: 1, Commercial: 2, Industrial: 3, Office: 4, Mixed: 5 } as const
export const Drain = { None: 0, Channel: 1 } as const

export const District = {
  Suburb: 0, CBD: 1, OldTown: 2, Kampung: 3, Commercial: 4, Industrial: 5, Port: 6, Coast: 7, Menteng: 8, Senayan: 9, Merdeka: 10, Rural: 11,
} as const
export const DISTRICT_NAMES = [
  'Perumahan', 'Sudirman–Thamrin', 'Kota Tua', 'Kampung', 'Glodok–Mangga Dua', 'Pulogadung', 'Tanjung Priok', 'Muara Angke', 'Menteng', 'Senayan', 'Medan Merdeka', 'Pinggiran',
]

/** Carriageway half-width, lane offsets (from centreline, driving on the left) and free speed in m/s. */
export const ROADS = [
  { name: '', half: 0, lanes: [] as number[], moto: 0, speed: 0, cost: 0, upkeep: 0, cap: 0 },
  { name: 'Local road', half: 3.4, lanes: [1.65], moto: 2.75, speed: 8, cost: 4, upkeep: 0.0011, cap: 1 },
  { name: 'Collector road', half: 6, lanes: [1.6, 4.4], moto: 3.0, speed: 11, cost: 9, upkeep: 0.0022, cap: 2 },
  { name: 'Arterial road', half: 8.5, lanes: [2.0, 4.9, 7.3], moto: 6.1, speed: 14, cost: 22, upkeep: 0.006, cap: 3 },
  { name: 'Toll highway', half: 9, lanes: [2.3, 5.1, 7.7], moto: 7.7, speed: 22, cost: 48, upkeep: 0.012, cap: 4 },
  { name: 'One-way street', half: 3.4, lanes: [1.65, -1.65], moto: 0, speed: 9, cost: 4, upkeep: 0.0011, cap: 2 },
]

/** Elevated rail deck height, metres. */
export const DECK = 10
