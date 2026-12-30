// Fits traffic to the drawn streets of Jakarta Selatan → src/world/maps/selatan-lanes.json. Run after bake-real.mjs.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
const root = fileURLToPath(new URL('..', import.meta.url)), out = `${root}src/world/maps/selatan-lanes.json`
writeFileSync(out, '{"moved":[],"loose":[]}')
const s = await createServer({ configFile: false, root, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' }), load = (p) => s.ssrLoadModule(p)
await (await load('/src/world/real.ts')).loadReal()
const { generate } = await load('/src/world/mapgen.ts'), { Simulation } = await load('/src/sim/simulation.ts'), { Lanes } = await load('/src/world/lanes.ts')
const sim = new Simulation('campaign', generate('selatan')), t = new Lanes(sim.w).settle()
writeFileSync(out, JSON.stringify(t)); console.log('crossings moved:', t.moved.length / 4, 'moves without a drawn way:', t.loose.length); await s.close(); process.exit()
