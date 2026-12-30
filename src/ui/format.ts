import type { Mode } from '../sim/simulation'
import { lang, number, t } from '../core/lang'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const date = (day: number) => `${(day % 30) + 1} ${(lang() === 'id' ? BULAN : MONTHS)[Math.floor((day % 360) / 30)]} ${2027 + Math.floor(day / 360)}`
export const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 6) * 10).padStart(2, '0')}`
export const int = (n: number) => number(Math.round(n))
/** Money is stored in billions of rupiah (miliar); show trillions once it gets long. */
export const rp = (v: number, mode?: Mode) => (mode === 'sandbox' ? t('Unlimited') : Math.abs(v) >= 10000 ? `Rp ${number(v / 1000, 1)} T` : `Rp ${v < 0 ? '−' : ''}${Math.abs(v) < 10 && v % 1 ? number(Math.abs(v), 1) : int(Math.abs(v))} M`)
export const delta = (v: number) => `${v < 0 ? '−' : '+'}${number(Math.abs(v), 1)}`
export const pct = (v: number) => `${Math.round(v * 100)}%`
