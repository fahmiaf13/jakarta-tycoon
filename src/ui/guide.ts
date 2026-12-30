import type { Engine } from '../engine'

/** One lesson: what to do, which button to point at, and how the game knows it is done. */
export interface Step { title: string; text: string; mark?: string; done: (now: Probe, start: Probe) => boolean }
/** What the lessons can see of the game. */
export interface Probe { x: number; z: number; span: number; yaw: number; tool: string; overlay: string; works: number; board: boolean; crews: number; speed: number }
export const probe = (g: Engine): Probe => { const w = g.sim.works, { x, z, span, yaw } = g.rig.aim; return { x, z, span, yaw, tool: g.tools.tool.k, overlay: g.userOverlayId, works: w.active.length + w.transit + w.flood + w.finished.widen, board: !!document.querySelector('.projects'), crews: g.sim.desk.busy, speed: g.sim.speed } }

export const STEPS: Step[] = [
  { title: 'Look around', text: 'Drag the map to move. W A S D works too.', done: (n, s) => Math.hypot(n.x - s.x, n.z - s.z) > 60 },
  { title: 'Closer', text: 'Turn the wheel to zoom towards the cursor.', done: (n, s) => Math.abs(Math.log(n.span / s.span)) > 0.3 },
  { title: 'Turn the city', text: 'Drag with the right button, or press Q and E.', done: (n, s) => Math.abs(n.yaw - s.yaw) > 0.4 },
  { title: 'Go to the job', text: 'Your first mission is a busway. Press “Show me” in the mission panel to fly there.', mark: 'show', done: (n, s) => Math.hypot(n.x - s.x, n.z - s.z) > 60 },
  { title: 'Read the proposals', text: 'You do not draw the city; your departments do. Open Projects in the panel on the right.', mark: 'tab-works', done: (n) => n.board },
  { title: 'Sign a project', text: 'The eye shows the route on the map. Approve the busway, the one marked Mission.', done: (n, s) => n.works > s.works },
  { title: 'Answer the people', text: 'Within a few days someone writes to you. Open Reports and send a crew. You have only two.', mark: 'tab-desk', done: (n) => n.crews > 0 },
  { title: 'Read the city', text: 'Open the eye at the bottom right and pick Congestion. Overlays show what a district lacks.', mark: 'overlays', done: (n, s) => n.overlay !== 'none' && n.overlay !== s.overlay },
  { title: 'You are the governor now', text: 'Finish the goals on the right. An election comes every 300 days, and you need half the vote. Budget sets what each department can do, Kelurahan shows who is unhappy, Policy changes the rules. Keys 1, 2 and 3 set the speed.', done: () => false },
]
