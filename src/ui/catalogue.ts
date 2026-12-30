import { AlarmSmoke, ArrowUpRight, Ban, Briefcase, Building2, BusFront, CircleDot, Construction, Droplets, Factory, Fence, Flame, GraduationCap, HeartPulse, Home, Landmark, Layers, MousePointer2, Recycle, Route, ShieldCheck, ShoppingBag, Signpost, Split, Store, Trees, TrainFront, TrainFrontTunnel, TramFront, Trash2, Warehouse, Waves, Waypoints, Zap, type LucideIcon } from 'lucide-react'
import { Rail, Road, ROADS, Zone } from '../core/constants'
import { ZONE_RGB, type OverlayId } from '../render/overlay'
import type { Tool } from '../input/tools'
import { PRICES } from '../sim/simulation'
import { DEFS, type BDef } from '../world/catalog'

export interface Item { tool: Tool; name: string; desc: string; cost: number; unit?: string; icon: LucideIcon; color?: string; def?: BDef }
export interface Group { id: string; name: string; icon: LucideIcon; items: Item[] }
const ICON: Record<string, LucideIcon> = { puskesmas: HeartPulse, hospital: HeartPulse, school: GraduationCap, university: GraduationCap, police: ShieldCheck, fire: Flame, park: Trees, musholla: Landmark, pasar: Store, waste: Recycle, powerplant: Zap, waterplant: Droplets, pump: Waves, pond: CircleDot }
const b = (id: string): Item => { const d = DEFS[id]; return { tool: { k: 'build', def: id }, name: d.name, desc: d.desc, cost: d.cost, icon: ICON[id] ?? Landmark, def: d } }
const zone = (t: number, name: string, desc: string, icon: LucideIcon): Item => ({ tool: { k: 'zone', t }, name, desc, cost: PRICES.zone, unit: 'plot', icon, color: t ? `rgb(${ZONE_RGB[t].join()})` : '#8a8f94' })
const road = (t: number, desc: string, icon: LucideIcon): Item => ({ tool: { k: 'road', t }, name: ROADS[t].name, desc, cost: ROADS[t].cost, unit: 'cell', icon })

export const GROUPS: Group[] = [
  { id: 'roads', name: 'Roads', icon: Route, items: [
    road(Road.Local, 'Two narrow lanes. Gives plots access.', Signpost), road(Road.Collector, 'Four lanes. Gathers traffic from local streets.', Route), road(Road.Arterial, 'Six lanes with a median. The only road that can carry a busway.', Waypoints), road(Road.Highway, 'Fast and grade separated. No driveways, meets collectors and arterials.', Split), road(Road.OneWay, 'Two lanes in the direction you drag.', ArrowUpRight)] },
  { id: 'zones', name: 'Zoning', icon: Layers, items: [
    zone(Zone.Residential, 'Residential', 'Homes. Kampung houses first, towers as land value climbs.', Home), zone(Zone.Commercial, 'Commercial', 'Ruko, minimarkets, malls and hotels.', ShoppingBag), zone(Zone.Office, 'Office', 'Needs an educated city. Becomes skyscrapers on valuable land.', Briefcase), zone(Zone.Industrial, 'Industrial', 'Workshops and factories. Pollutes, so keep it downwind.', Factory), zone(Zone.Mixed, 'Mixed use', 'Shops below, homes above.', Building2), zone(Zone.None, 'Remove zone', 'Stops new growth. Existing buildings stay.', Ban)] },
  { id: 'transit', name: 'Transit', icon: BusFront, items: [
    { tool: { k: 'busway' }, name: 'TransJakarta busway', desc: 'A separated bus lane on arterial roads.', cost: PRICES.busway, unit: 'cell', icon: BusFront }, { tool: { k: 'halte' }, name: 'Busway shelter', desc: 'Two or more on one busway start a service.', cost: PRICES.halte, icon: Store },
    { tool: { k: 'rail', t: Rail.MRT }, name: 'MRT track', desc: 'Six-car trains, highest speed.', cost: PRICES.track[1], unit: 'cell', icon: TrainFrontTunnel }, { tool: { k: 'rail', t: Rail.LRT }, name: 'LRT track', desc: 'Lighter and cheaper, four cars.', cost: PRICES.track[2], unit: 'cell', icon: TramFront }, { tool: { k: 'rail', t: Rail.KRL }, name: 'KRL Commuterline', desc: 'High-capacity suburban rail.', cost: PRICES.track[3], unit: 'cell', icon: TrainFront }, { tool: { k: 'station' }, name: 'Station', desc: 'On straight elevated track. Two per line to run trains.', cost: PRICES.station[2], icon: Building2 }] },
  { id: 'flood', name: 'Flood control', icon: Waves, items: [
    { tool: { k: 'drain' }, name: 'Drainage channel', desc: 'Drains its cell and neighbours. Runs under roads.', cost: PRICES.drain, unit: 'cell', icon: Waypoints }, b('pump'), b('pond'), { tool: { k: 'riverwall' }, name: 'River normalisation', desc: 'Raises and straightens the banks by 1.7 m.', cost: PRICES.riverwall, unit: 'cell', icon: Fence }, { tool: { k: 'seawall' }, name: 'Sea wall', desc: 'Holds back 2.4 m of tide and surge.', cost: PRICES.seawall, unit: 'cell', icon: Fence }] },
  { id: 'services', name: 'Services', icon: HeartPulse, items: ['puskesmas', 'hospital', 'school', 'university', 'police', 'fire'].map(b) },
  { id: 'utility', name: 'Utilities', icon: Zap, items: ['powerplant', 'waterplant', 'waste'].map(b) },
  { id: 'life', name: 'Parks & community', icon: Trees, items: ['park', 'musholla', 'pasar'].map(b) },
  { id: 'land', name: 'Landmarks', icon: Landmark, items: ['monas', 'bundaran', 'gbk', 'jis', 'istiqlal', 'cathedral', 'fatahillah', 'dpr'].map(b) },
]
export const SELECT = MousePointer2, DOZE = Trash2
export const sameTool = (a: Tool, c: Tool) => a.k === c.k && (a as { t?: number }).t === (c as { t?: number }).t && (a as { def?: string }).def === (c as { def?: string }).def

type Ramp = 'good' | 'bad' | 'blue' | 'gold'
export const OVERLAYS: { id: OverlayId; name: string; ramp?: Ramp; lo?: string; hi?: string; icon: LucideIcon }[] = [
  { id: 'none', name: 'No overlay', icon: Ban }, { id: 'zones', name: 'Zoning', icon: Layers }, { id: 'land', name: 'Land value', ramp: 'gold', lo: 'Low', hi: 'High', icon: Landmark }, { id: 'happy', name: 'Happiness', ramp: 'good', lo: 'Unhappy', hi: 'Happy', icon: Home }, { id: 'traffic', name: 'Congestion', ramp: 'bad', lo: 'Flowing', hi: 'Macet', icon: Construction }, { id: 'transit', name: 'Transit reach', ramp: 'blue', lo: 'Far', hi: 'Near', icon: BusFront }, { id: 'flood', name: 'Flood risk', ramp: 'blue', lo: 'Low', hi: 'High', icon: Waves }, { id: 'pollution', name: 'Air pollution', ramp: 'bad', lo: 'Clean', hi: 'Foul', icon: AlarmSmoke }, { id: 'health', name: 'Health', ramp: 'good', lo: 'None', hi: 'Full', icon: HeartPulse }, { id: 'education', name: 'Education', ramp: 'good', lo: 'None', hi: 'Full', icon: GraduationCap }, { id: 'police', name: 'Safety', ramp: 'good', lo: 'None', hi: 'Full', icon: ShieldCheck }, { id: 'fire', name: 'Fire cover', ramp: 'good', lo: 'None', hi: 'Full', icon: Flame }, { id: 'park', name: 'Parks', ramp: 'good', lo: 'None', hi: 'Full', icon: Trees }, { id: 'waste', name: 'Waste', ramp: 'good', lo: 'None', hi: 'Full', icon: Warehouse }]
