/** `classic` is the original invented bay map; the other two are drawn from OpenStreetMap. */
export type AreaId = 'pusat' | 'selatan' | 'classic'
export interface Area {
  name: string; blurb: string
  /** camera target, in cells, for a new city and for the menu backdrop */
  start: [number, number]; shot: [number, number]
  /** part of tax income that stays with the province; keeps rich central districts from being free money */
  levy: number
}
export const AREAS: Record<AreaId, Area> = {
  pusat: { name: 'Jakarta Pusat', blurb: 'Monas, Thamrin, Menteng, Tanah Abang', start: [54, 56], shot: [50, 96], levy: 0.12 },
  selatan: { name: 'Jakarta Selatan', blurb: 'Senayan, Semanggi, SCBD, Blok M', start: [52, 44], shot: [60, 40], levy: 0.08 },
  classic: { name: 'Jakarta Bay', blurb: 'The invented coastal map', start: [54, 56], shot: [54, 65], levy: 0 },
}
export const REAL: AreaId[] = ['pusat', 'selatan']
/** Low ground beside the river that floods first: centre and radii in cells. */
export const BASINS: Partial<Record<AreaId, [number, number, number, number, number][]>> = {
  pusat: [[10, 88, 9, 10, 1.7], [112, 76, 8, 8, 0.9]],
  selatan: [[89, 92, 9, 10, 1.7], [84, 20, 8, 8, 0.9]],
}
