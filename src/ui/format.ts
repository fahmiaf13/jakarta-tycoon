import type { Mode } from '../sim/simulation'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const date = (day: number) => `${(day % 30) + 1} ${MONTHS[Math.floor((day % 360) / 30)]} ${2027 + Math.floor(day / 360)}`
export const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 6) * 10).padStart(2, '0')}`
export const int = (n: number) => Math.round(n).toLocaleString('en')
/** Money is stored in billions of rupiah (miliar); show trillions once it gets long. */
export const rp = (v: number, mode?: Mode) => (mode === 'sandbox' ? 'Unlimited' : Math.abs(v) >= 10000 ? `Rp ${(v / 1000).toFixed(1)} T` : `Rp ${v < 0 ? '−' : ''}${Math.abs(v) < 10 && v % 1 ? Math.abs(v).toFixed(1) : int(Math.abs(v))} M`)
export const delta = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`
export const pct = (v: number) => `${Math.round(v * 100)}%`
