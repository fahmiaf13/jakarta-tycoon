# Jakarta: Metropolis Rising

A 3D city-building game set in Jakarta, running in the browser on WebGL 2. Run the capital through a twelve-mission campaign, or build freely in sandbox mode.

```sh
pnpm install
pnpm dev      # http://localhost:5173
pnpm build    # type-check and bundle to dist/
pnpm lint
```

Needs a browser with WebGL 2 and hardware acceleration.

## Controls

| Input | Action |
| --- | --- |
| Drag, `WASD`, screen edge | Move |
| Right-drag, `Q` `E` | Rotate |
| Wheel | Zoom to cursor |
| `F1` to `F4` | Isometric, free orbit, street level, district |
| Double-click a building | Visit it at street level |
| `R` / `B` / `Esc` | Rotate building and bulldoze (sandbox), cancel |
| `Z`, `Ctrl`/`Cmd` + `Z` | Undo, up to 20 actions (sandbox) |
| `Space`, `1` `2` `3` | Pause, speed |
| `P` | Hide the interface |
| `M` | Mute |

## Policies, events and missions

- Up to three policies run at once (`src/sim/policy.ts`). Each changes traffic, transit, happiness, pollution, flooding or the budget.
- An event arrives every 22 to 40 days in the campaign (`src/sim/events.ts`). Some answers start a situation that lasts several days.
- In the campaign nothing builds itself: zoning is off, and plots change only when the player acts. A building lost to fire leaves a plot whose rebuilding can be paid for under City. In the sandbox zoned land still grows.
- Public support follows the happiness of each kelurahan (`src/sim/office.ts`). An election comes every 300 days and takes 50%; the campaign autosaves 60 days before it. Forty-five days under 20% cost the job early. Flood waves start milder in the campaign and reach full strength over two terms.
- Departments propose public works (`src/sim/projects.ts`): busways, rail lines, drains, river banks, sea walls and wider roads, on routes worked out from the map as it stands. The governor approves or rejects them; up to three are built at once. The build toolbar exists only in the sandbox.
- Departments also propose public buildings (`src/sim/facilities.ts`): clinics, schools, police and fire stations, parks, waste sites, pumps and utilities, on the plot that helps most people. The governor approves, rejects, asks for another plot, or asks for a building in one kelurahan. Small buildings on the plot are cleared, and the kelurahan that loses homes or jobs holds it against the governor for a while.
- Proposals, reports and building sites stand on the map as department crests ([src/ui/Pins.tsx](src/ui/Pins.tsx)); clicking one opens its card on the spot. With the Kelurahan panel open the map shows the mood of each kelurahan instead. Crest colours and signs are in [src/ui/looks.ts](src/ui/looks.ts) and are invented, not official logos.
- Reports come in from the kelurahan (`src/sim/desk.ts`), drawn from what is wrong there. Two crews answer them, up to five if hired; a report left alone gets worse. Roads, drains and pumps wear, and the repair budget sets the condition they settle at.
- A report stands in a real street (`place` in `src/sim/desk.ts`) and can be seen there: rubbish, potholes, silt, broken glass or a queue of patients, more of it the longer it waits. The crew drives in, works from one spot to the next until the street is clear, and leaves; bins, a police post or a clinic tent stay for the month its help lasts. `src/render/scenes.ts` draws all of this from the state of the report and changes nothing in the simulation.
- Eight departments have a budget from 50% to 150% (`src/sim/govern.ts`). Services drift towards what their budget is worth over about two weeks; at 100% a state grant covers the staff. Up to two kelurahan can have priority, which moves crews there from the rest of the city.
- After the seven missions of an area come five more (`secondTerm` in `src/sim/campaign.ts`), with targets set from the city as it then stands. Finished saves from before they existed carry on with them.
- A first campaign opens with nine short lessons (`src/ui/guide.ts`). They can be skipped, and replayed from the pause menu.

## Languages

The interface is in English and Indonesian. English text is the key: `t('…')` looks it up in `src/core/id.ts` and falls back to English. The simulation stores messages with `msg('… {0}', value)`, so news already in a save follows the language too.

## How it is put together

The simulation knows nothing about React or Three.js. It advances in fixed steps, and rendering interpolates between them.

| Path | Role |
| --- | --- |
| `src/world` | Map state in typed arrays, building catalogue, city generator, baked maps |
| `src/core` | Constants, maths and the two languages |
| `src/sim` | Traffic (15 Hz), flood (4 Hz), transit, weather, economy, growth, policies, events, campaign, undo |
| `src/render` | Materials, procedural models, instancing and LOD, sky, water, post-processing |
| `src/input` | Camera rig and construction tools |
| `src/ui` | React interface, fed by a Zustand snapshot four times a second |
| `src/audio` | Synthesised city sound, effects and generative music |
| `src/save` | IndexedDB saves: three slots plus one autosave per mode and area |
| `tools/bake-map.mjs` | Turns OpenStreetMap data into the maps |
| `src/engine.ts` | Frame loop, adaptive quality, and the bridge between all of the above |

All geometry and textures are generated in code at load; there are no model, image or audio files. Street maps are the one exception, see below. Sound starts after the first click or key press, because browsers block it before that.

## Maps

A new city starts in one of two real areas, each a grid of 128 × 128 cells with north up and one cell per 30 m of the real city (about 3.8 km across). In the game a cell is drawn 20 units wide.

- **Jakarta Pusat**: Monas and Merdeka Square, Istiqlal, Thamrin, Bundaran HI, Menteng, Tanah Abang.
- **Jakarta Selatan**: Senayan and GBK, Semanggi, SCBD, Kebayoran Baru, Blok M.

These are the cores of the two municipalities, not their full extent. The original invented coastal map is still there as **Jakarta Bay**.

### Jakarta Selatan: true shapes

Selatan is drawn at 2/3 of life size from the mapped geometry itself (`src/render/realcity.ts`, `src/world/real.ts`):

- **From OpenStreetMap:** street centrelines, widths and lane counts, flyovers and ramps (Semanggi included), building outlines, named parks, pitches, pools and car parks, canals, the elevated MRT with its two stations, the LRT curve at Kuningan and the commuter line at the north-west corner, mapped trees.
- **Railways:** track follows the mapped line; [src/world/track.ts](src/world/track.ts) turns rail cells into smooth curves on every map, and both the drawn viaduct and the trains use them. The tunnel mouth, ramp height, columns and station buildings are generic. The LRT and commuter line have no station inside this area, so their trains only pass through and carry no riders until you build two stations.
- **Estimated:** heights where the map gives none (most houses; the towers along Sudirman and in SCBD mostly have real ones), flyover heights, some lane counts, and most street and garden trees.
- **Traffic:** vehicles drive on the streets as drawn, in their painted lanes ([src/world/lanes.ts](src/world/lanes.ts)). The game's road grid allows some moves the real streets do not, such as turning across a median. Drivers avoid those, but a few still cross the grass there.
- **Modelled by hand:** ASEAN Secretariat, Blok M Plaza, Pacific Place with The Ritz-Carlton, Masjid Agung Al-Azhar, the Indonesia Stock Exchange, The Energy, Artha Graha, Treasury Tower, Jakarta Convention Center, Indonesia Arena and the Patung Pemuda statue. They are simplified from photographs and stand on their mapped footprints ([src/render/icons.ts](src/render/icons.ts); ids and heights in [src/world/icons.json](src/world/icons.json)). No exterior photo of Blok M Plaza was found, so its facade is a guess. GBK is a model on its true site.
- **Names:** selecting a building shows its OpenStreetMap name where the map has one. The type below it is the game's own, so Indonesia Arena counts as an office.
- **Generic:** every other facade and roof, chosen by building type. They are not copies of the real buildings.

Bends and junction corners are rounded a little from the mapped points, and ground cover (yards, lawns, parking, bare earth) is a smooth field, not a grid. Yards around buildings are estimated from the outlines.

The simulation still runs on the grid. Each road cell sits on the real centreline and knows which neighbours it joins, so traffic, buses and people follow the true curves. Cars on the toll road are scenery that follows the time of day; all other traffic is simulated. Cells the player changes switch from the mapped shapes to the game's own roads and buildings. Selatan cities saved before this map keep the older square-grid version, which `selatan.json` is kept for.

### Jakarta Pusat: grid version

From OpenStreetMap: main and residential streets, rivers and canals, parks, elevated rail and stations, kelurahan boundaries, land use, landmark positions, and the sites of schools, clinics, hospitals, malls, hotels and tall buildings. Invented: building models, ordinary houses and shops, ground height, some back streets, and the campaign's starting busway. Diagonal roads turn into steps because the game's road grid has four directions. Toll roads and the underground part of the MRT are left out.

The maps are baked into `src/world/maps/*.json`, so the game never calls OpenStreetMap. To rebuild them:

```sh
node tools/bake-map.mjs            # from the download cached in tools/osm/
node tools/bake-map.mjs --fetch    # download fresh data from the Overpass API first
node tools/bake-real.mjs           # true-shape Selatan → selatan-real.json (also takes --fetch)
node tools/bake-lanes.mjs          # fits traffic to its streets → selatan-lanes.json; run after bake-real
```

`selatan-real.json` is about 1.9 MB (0.85 MB compressed) and is only downloaded when Selatan is played.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the Open Database License. The baked map files are derived from that data and carry the same licence.

`/gallery.html` on the dev server shows single models, for example `/gallery.html?m=tower:0,ruko:1&h=18`. It is not part of the production build.
# jakarta-tycoon
