import type { CSSProperties } from 'react'
import type { Look } from './looks'

const SHIELD = 'M16 1.2 30 5v13.2C30 27.4 24.2 33 16 36.8 7.800 33 2 27.400 2 18.200V5Z'
/** A department's crest. Its pointed foot marks the spot when it stands on the map. */
export const Emblem = ({ look, size = 34 }: { look: Look; size?: number }) => (
  <i className="emblem" style={{ '--c': look.c, width: size, height: size * 1.19 } as CSSProperties} aria-hidden="true"><svg viewBox="0 0 32 38"><path d={SHIELD} /></svg><look.icon size={size * 0.52} strokeWidth={2.2} /></i>
)
/** The governor's own crest: Monas on a dark field. */
export const Crest = () => <svg className="crest" viewBox="0 0 32 38" aria-hidden="true"><path d={SHIELD} className="field" /><path d="M16 6.500c2.100 2.300 2.800 3.800 2.800 5.100a2.800 2.800 0 0 1-5.600 0c0-1.300.7-2.800 2.800-5.100Z" className="flame" /><path d="M15.100 15.300h1.800l.8 7.700h3.300l1.200 3.600H9.800L11 23h3.300z" className="tower" /><path d="M8 29.600q2-1.600 4 0t4 0 4 0 4 0" className="wave" /></svg>
