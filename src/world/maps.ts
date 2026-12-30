import { NN } from '../core/constants'
import type { AreaId } from './areas'
import pusat from './maps/pusat.json'
import selatan from './maps/selatan.json'

type Layer = 'terrain' | 'road' | 'dir' | 'rail' | 'station' | 'district' | 'place' | 'corridor'
type Raw = Record<Layer, string> & { names: string[]; lots: [string, number, number, number][]; pois: [string, number, number, string][] }
export type CityMap = Record<Layer, Uint8Array> & Pick<Raw, 'names' | 'lots' | 'pois'>

/** Run-length pairs (count, value) in base64, as written by tools/bake-map.mjs. */
function unpack(s: string) { const b = atob(s), o = new Uint8Array(NN); let p = 0; for (let i = 0; i < b.length; i += 2) { const n = b.charCodeAt(i); o.fill(b.charCodeAt(i + 1), p, p + n); p += n } return o }
const cache = new Map<AreaId, CityMap>()
export function cityMap(id: AreaId): CityMap | null {
  if (id === 'classic') return null; let m = cache.get(id)
  if (!m) { const r = (id === 'pusat' ? pusat : selatan) as unknown as Raw; m = { terrain: unpack(r.terrain), road: unpack(r.road), dir: unpack(r.dir), rail: unpack(r.rail), station: unpack(r.station), district: unpack(r.district), place: unpack(r.place), corridor: unpack(r.corridor), names: r.names, lots: r.lots, pois: r.pois }; cache.set(id, m) }
  return m
}
