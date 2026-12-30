import type * as THREE from 'three'
import { B } from './kit'
import * as L from './lowrise'
import * as H from './highrise'
import * as C from './civic'
import * as K from './landmarks'
import * as T from './nature'
import * as S from './street'
import { PEOPLE } from './people'
import * as V from './vehicles'

export interface ModelDef {
  fn: (b: B, v: number) => void
  /** number of seed variants exposed as key:0..n-1 */
  n: number
  /** bounding radius / height used for culling & LOD */
  r: number; h: number
  leaf?: boolean
  /** scales LOD distances: >1 keeps detail further away */
  bias?: number
  /** scales only the distance at which the close-up model takes over */
  near?: number
}
const d = (fn: ModelDef['fn'], n: number, r: number, h: number, o: Partial<ModelDef> = {}): ModelDef => ({ fn, n, r, h, ...o })
const leaf = { leaf: true, near: 0.5 }

export const MODELS: Record<string, ModelDef> = {
  kampung: d(L.kampung, 8, 15, 11), perumahan: d(L.perumahan, 6, 15, 10), ruko: d(L.ruko, 8, 15, 18), foodcourt: d(L.foodcourt, 2, 15, 5), minimart: d(L.minimart, 3, 15, 7), kos: d(L.kos, 4, 15, 18), musholla: d(L.musholla, 3, 15, 18), pasar: d(L.pasar, 2, 29, 12), colonial: d(L.colonial, 4, 15, 14), nelayan: d(L.nelayan, 4, 15, 6), park: d(L.park, 4, 15, 5),
  tower: d(H.tower, 8, 32, 190), office: d((b, v) => H.office(b, v), 6, 15, 32), officeL: d((b, v) => H.office(b, v, true), 4, 29, 70), apartment: d(H.apartment, 5, 29, 125), rusun: d(H.rusun, 3, 29, 55), mall: d(H.mall, 3, 43, 36), hotel: d(H.hotel, 3, 29, 115), mixed: d(H.mixed, 4, 29, 95),
  hospital: d(C.hospital, 1, 37, 42), puskesmas: d(C.puskesmas, 1, 15, 11), school: d(C.school, 1, 29, 15), university: d(C.university, 1, 43, 50), police: d(C.police, 1, 23, 25), fire: d(C.fire, 1, 23, 24), powerplant: d(C.powerplant, 1, 43, 42), waterplant: d(C.waterplant, 1, 29, 28), pump: d(C.pump, 1, 15, 8), pond: d(C.pond, 1, 29, 3), waste: d(C.waste, 1, 29, 17),
  warehouse: d(C.warehouse, 4, 29, 14), factory: d(C.factory, 3, 29, 29), containers: d(C.containers, 4, 29, 21), workshop: d(C.workshop, 3, 15, 9),
  monas: d(K.monas, 1, 72, 130, { bias: 1.4 }), bundaran: d(K.bundaran, 1, 32, 31, { bias: 1.4 }), gbk: d(K.gbk, 1, 108, 36), jis: d(K.jis, 1, 108, 55), istiqlal: d(K.istiqlal, 1, 57, 68), cathedral: d(K.cathedral, 1, 29, 54), fatahillah: d(K.fatahillah, 1, 50, 30), dpr: d(K.dpr, 1, 50, 32),
  quayCrane: d(K.quayCrane, 1, 56, 64), cargoShip: d(K.cargoShip, 1, 80, 45), phinisi: d(K.phinisi, 3, 19, 27), fishingBoat: d(K.fishingBoat, 4, 7, 6),
  trembesi: d(T.trembesi, 3, 8, 11, leaf), ketapang: d(T.ketapang, 2, 5, 10, leaf), flamboyant: d(T.flamboyant, 2, 6, 9, leaf), mango: d(T.mango, 2, 5, 10, leaf), banana: d(T.banana, 2, 3, 4, leaf), bougain: d(T.bougain, 2, 2, 2.4, leaf), palm: d(T.palm, 3, 5, 12, leaf), palmS: d(T.palmS, 2, 3, 6, leaf),
  lamp: d(S.lamp, 2, 3, 10), pole: d(S.pole, 3, 20, 9, { bias: 0.4 }), signal: d(S.signal, 1, 4, 7), gantry: d(S.gantry, 1, 11, 8), busStop: d(S.busStop, 1, 3, 3), halte: d(S.halte, 1, 11, 5), board: d(S.board, 5, 7, 15), vendor: d(S.vendor, 6, 3, 3), scaffold: d(S.scaffold, 1, 15, 3), towerCrane: d(S.towerCrane, 1, 45, 82),
  seawall: d(S.seawall, 1, 14, 4), riverwall: d(S.riverwall, 1, 14, 4), channel: d(S.channel, 1, 11, 1), parapet: d(S.parapet, 1, 14, 3), pier: d(S.pier, 1, 11, 2),
}
export const VEHICLES: Record<string, (b: B, v: number) => void> = {
  mpv: V.mpv, suv: V.suv, sedan: V.sedan, taxi: V.taxi, police: V.policecar, angkot: V.angkot, bajaj: V.bajaj, motor: V.motor, motor2: V.motor2, ojol: V.ojol, ojolbox: V.ojolbox, brt: V.brt, metromini: V.metromini, truck: V.truck, openTruck: V.openTruck, firetruck: V.firetruck, ambulance: V.ambulance,
  mrt: (b) => V.train(b, 0), lrt: (b) => V.train(b, 1), krl: (b) => V.train(b, 2),
}
export const PEDS = PEOPLE

export function buildGeo(fn: (b: B, v: number) => void, v: number, lod: number): { geo: THREE.BufferGeometry; props: B['props'] } {
  const b = new B(lod); fn(b, v)
  return { geo: b.build(), props: b.props }
}
