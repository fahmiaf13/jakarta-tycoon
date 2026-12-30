import type { Engine } from '../engine'

/** One lesson: what to do, which button to point at, and how the game knows it is done. */
export interface Step { title: string; text: string; mark?: string; done: (now: Probe, start: Probe) => boolean }
/** What the lessons can see of the game. */
export interface Probe { x: number; z: number; span: number; yaw: number; tool: string; overlay: string; busway: number; shelters: number; speed: number }
export const probe = (g: Engine): Probe => { const w = g.sim.w; let busway = 0, shelters = 0; for (let i = 0; i < w.busway.length; i++) { if (w.busway[i]) busway++; if (w.station[i] === 1) shelters++ } const { x, z, span, yaw } = g.rig.aim; return { x, z, span, yaw, tool: g.tools.tool.k, overlay: g.userOverlayId, busway, shelters, speed: g.sim.speed } }

export const STEPS: Step[] = [
  { title: 'Look around', text: 'Drag the map to move. W A S D works too.', done: (n, s) => Math.hypot(n.x - s.x, n.z - s.z) > 60 },
  { title: 'Closer', text: 'Turn the wheel to zoom towards the cursor.', done: (n, s) => Math.abs(Math.log(n.span / s.span)) > 0.3 },
  { title: 'Turn the city', text: 'Drag with the right button, or press Q and E.', done: (n, s) => Math.abs(n.yaw - s.yaw) > 0.4 },
  { title: 'Go to the job', text: 'Your first mission is a busway. Press “Show me” in the mission panel to fly there.', mark: 'show', done: (n, s) => Math.hypot(n.x - s.x, n.z - s.z) > 60 },
  { title: 'Pick the busway', text: 'Open Transit on the left, then choose TransJakarta busway.', mark: 'transit', done: (n) => n.tool === 'busway' },
  { title: 'Paint the lane', text: 'Drag along the main road, starting from the end of the lane that is already there.', done: (n, s) => n.busway > s.busway },
  { title: 'Add a shelter', text: 'Choose Busway shelter and click on the new lane. Buses stop only where there is a shelter.', mark: 'transit', done: (n, s) => n.shelters > s.shelters },
  { title: 'Read the city', text: 'Open the eye at the bottom right and pick Congestion. Overlays show what a district lacks.', mark: 'overlays', done: (n, s) => n.overlay !== 'none' && n.overlay !== s.overlay },
  { title: 'You are the governor now', text: 'Finish the goals on the right. Press Z to undo a mistake, and 1, 2 or 3 to change the speed. Policies are in the panel on the right.', done: () => false },
]
