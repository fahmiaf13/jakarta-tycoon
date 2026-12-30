'use no memo' // the compiler would keep t('…') results after the language changes; see core/lang.ts
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Engine } from './engine'
import { msg, t as tr } from './core/lang'
import { useUI } from './ui/store'

// Three.js and the game load after the first paint, behind the loading screen.
const Hud = lazy(() => import('./ui/Hud').then((m) => ({ default: m.Hud })))
const MainMenu = lazy(() => import('./ui/Menus').then((m) => ({ default: m.MainMenu })))
const PauseMenu = lazy(() => import('./ui/Menus').then((m) => ({ default: m.PauseMenu })))

function Toast() {
  const t = useUI((u) => u.toast), set = useUI((u) => u.set)
  useEffect(() => { if (!t) return; const h = setTimeout(() => set({ toast: null }), 3200); return () => clearTimeout(h) }, [t, set])
  return <div className="toast" role="status">{t && <span key={t.id}>{tr(t.text)}</span>}</div>
}

export default function App() {
  useUI((u) => u.lang); const ref = useRef<HTMLCanvasElement>(null), [g, setG] = useState<Engine | null>(null)
  const screen = useUI((u) => u.screen), paused = useUI((u) => u.paused), loading = useUI((u) => u.loading), text = useUI((u) => u.loadingText), error = useUI((u) => u.error)
  useEffect(() => {
    let e: Engine | null = null, gone = false; const canvas = ref.current!
    const fail = (err: unknown, error: string) => { console.error(err); if (!gone) useUI.getState().set({ screen: 'error', error }) }
    void (async () => {
      let mod: typeof import('./engine')
      try { mod = await import('./engine') } catch (err) { fail(err, 'The game files could not be downloaded. Check your connection and reload.'); return }
      if (gone) return
      try { e = new mod.Engine(canvas) } catch (err) { fail(err, 'This browser could not start WebGL 2. Turn on hardware acceleration and reload.'); return }
      if (import.meta.env.DEV) (window as unknown as { game: Engine }).game = e
      try { await e.init(); if (!gone) setG(e) } catch (err) { fail(err, msg('The city failed to load: {0}', String(err))) }
    })()
    return () => { gone = true; e?.dispose() }
  }, [])
  return (
    <>
      <canvas ref={ref} className="world" aria-label={tr('City view')} />
      <Suspense fallback={null}>
      {g && screen === 'menu' && <MainMenu g={g} />}
      {g && screen === 'game' && <Hud g={g} />}
      {g && screen === 'game' && paused && <PauseMenu g={g} />}
      </Suspense>
      {screen === 'loading' && <div className="load"><h1>Jakarta</h1><i><i style={{ transform: `scaleX(${loading})` }} /></i><p>{tr(text)}</p></div>}
      {screen === 'error' && <div className="load"><h1>Jakarta</h1><p>{tr(error)}</p></div>}
      <Toast />
    </>
  )
}
