# Conveyor Lines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Colored overlay lines showing which conveyor paths connect supplies and users for ammo, hydrogen, ice, oxygen, components and ore.

**Architecture:** Rust reads port markers from each block model in the player's install. TypeScript turns them by block orientation, builds a directed port graph, finds routes per kind, and draws them with three.js over the ship.

**Tech Stack:** Tauri 2, Rust, TypeScript, three.js (`three/examples/jsm/lines/*`), vitest.

**Spec:** [2026-11-25-conveyor-lines-design.md](../specs/2026-11-25-conveyor-lines-design.md)

## Global Constraints

- Game data comes only from the player's own install. No game files or port tables in the repo.
- No connection may be shown that the ports do not support.
- With all toggles off and no Inspect tool, building behaves exactly as before.
- The user is learning Rust: comment heavily, use whole-word names (x, y, z excepted).
- Only the main grid. Sorter filters are ignored. Sorters are one-way.
- **Commit and push only when the user asks.** No attribution lines. Changelog lines start with Added, Adjusted or Fixed.
- **Stop for the user's in-game check** after Task 2, after Task 5 and after Task 8.
- Checks for every task: `npx tsc --noEmit`, `npx vitest run`, and in `src-tauri`: `cargo test --lib`, `cargo clippy --lib`.

## Facts found in the game files (do not rediscover)

- Port markers are model "dummies". Large port: `detector_conveyor_*`, `detector_conveyorline_*`. Small: `detector_conveyor_small_*`, `detector_conveyorline_small_*`. Anything containing `section` is not a port.
- Sorters: `detector_conveyorline_in_*` (items enter) and `detector_conveyorline_out_*` (items leave). In `ConveyorSorter.mwm`, `in` is at z=+1.01, `out` at z=-1.19.
- Marker position is the last matrix row, in meters, relative to the block center, axes x right, y up, z backward. It sits on or slightly inside a face (`CargoContainer.mwm`: x=±3.62, z=±3.60). `ConveyorTube.mwm`: y=±1.24. `ConveyorTubeCurved.mwm`: y=-1.24 and x=+1.25.
- Cell size: Large 2.5 m, Small 0.5 m.

## Review Focus

- A block with no model, no port markers, or a mod block: it simply has no ports; nothing errors.
- A model that fails to load: the other blocks' lines still show, and the status line says one block was skipped.
- Neighbors that touch on a face where only one of them has a port: not connected.
- A ship of 2,000 blocks: hovering stays smooth, because routes are recalculated only when the ship changes.
- Clear, undo, import, or switching grid size while lines are on: no stale lines or markers remain.

## File Structure

| File | Responsibility |
|------|----------------|
| `src-tauri/src/conveyor.rs` (new) | Turn model markers into ports |
| `src-tauri/src/mwm.rs`, `lib.rs`, `se1.rs` | Expose markers, add command, add `gas` to `BlockInfo` |
| `src/conveyor/ports.ts` (new) | Port types, loading and cache, turning into world cells |
| `src/conveyor/graph.ts` (new) | Directed port graph |
| `src/conveyor/roles.ts` (new) | Who supplies and uses each kind; marker shapes |
| `src/conveyor/routes.ts` (new) | Routes, starved blocks, dashed parts |
| `src/conveyor/overlay.ts` (new) | Drawing lines and markers |
| `src/ship.ts`, `src/viewport.ts`, `src/ui.ts`, `index.html`, `src/styles.css` | Wiring and controls |

---

### Task 1: Read ports from a model (Rust)

**Files:** Create `src-tauri/src/conveyor.rs`. Modify `src-tauri/src/mwm.rs`, `src-tauri/src/lib.rs`.

**Interfaces — Produces:**
- `mwm::marker_positions(install: &Path, model: &str) -> Result<Vec<(String, [f32; 3])>, String>` (dummies of the base model file).
- `conveyor::Port { cell: [i32; 3], face: [i32; 3], small: bool, flow: PortFlow }`, `PortFlow` serialized as `"both" | "in" | "out"`. `cell` counts from the block's lowest local corner; `face` is a unit axis vector in local axes.
- `conveyor::ports_from_markers(markers: &[(String, [f32; 3])], size: [i32; 3], cell_meters: f32, offset: [f32; 3]) -> Vec<Port>`
- Command `load_block_ports(model_path: String, size: [i32; 3], cube_size: String, model_offset: [f32; 3]) -> Result<Vec<Port>, String>`

- [ ] **Step 1: Failing tests** in `conveyor.rs`:

```rust
// names and positions as found in the game's files
// straight tube, size [1,1,1], 2.5 m: two large ports
//   ("detector_conveyorline_001",[0.0,-1.24,0.0]) -> cell [0,0,0] face [0,-1,0]
//   ("detector_conveyorline_002",[0.0, 1.24,0.0]) -> cell [0,0,0] face [0, 1,0]
fn a_straight_tube_has_ports_on_its_two_ends()
// "detector_conveyor_section_01" -> ignored; "subpart_x" -> ignored
fn section_markers_are_not_ports()
// "detector_conveyor_small_1" and "detector_conveyorline_small_2" -> small == true
fn small_markers_make_small_ports()
// "..._in_002" at [0,0,1.01] -> flow In, face [0,0,1]; "..._out_005" at [0.01,0,-1.19] -> Out, face [0,0,-1]
fn a_sorter_has_one_way_ports()
// size [1,2,1]: marker [0,-1.25,1.18] -> cell [0,0,0] face [0,0,1]; marker [0,2.43,0] -> cell [0,1,0] face [0,1,0]
fn ports_of_a_tall_block_land_in_the_right_cell()
// two markers giving the same cell, face and size -> one port
fn duplicate_markers_give_one_port()
// real install: CargoContainer.mwm gives 4 ports, ConveyorTube.mwm 2, ConveyorSorter.mwm one In and one Out
fn real_models_give_the_expected_ports()
```

For the last test take `size` from the catalog entry that uses each model.

- [ ] **Step 2:** `cargo test --lib conveyor` fails (no such module).
- [ ] **Step 3:** Implement. Add `offset` to the position first. The face is the axis with the largest `|position| / (size * cell_meters / 2)`; its sign is the face direction. Pull the point 0.1 m inward along that axis, then `cell = floor((position + half) / cell_meters)`, clamped to the block. A marker with a non-finite number, or a size below 1, is skipped.
- [ ] **Step 4:** `cargo test --lib` and `cargo clippy --lib` pass.

### Task 2: Show ports on placed blocks (stage 1)

**Files:** Create `src/conveyor/ports.ts`, `src/conveyor/ports.test.ts`, `src/conveyor/overlay.ts`. Modify `src/ship.ts`, `src/viewport.ts`, `src/ui.ts`, `index.html`.

**Interfaces — Consumes:** `load_block_ports`, `orientationAxes`, `footprint`.
**Produces:**
- `interface Port { cell: Vector; face: Vector; small: boolean; flow: "both" | "in" | "out" }`
- `interface WorldPort extends Port { blockId: number }` (cell and face in world grid)
- `toWorldPorts(block: PlacedBlock, ports: Port[]): WorldPort[]`
- `loadPorts(info: BlockInfo): Promise<Port[]>` (cached by model path; `[]` for no model or in a plain browser; rejects on load failure and does not cache the failure)
- `Ship.revision: number`, increased by every change including undo, clear, replaceAll and setGridSize
- `class ConveyorOverlay { constructor(scene: THREE.Scene); showPorts(ports: WorldPort[]): void; clear(): void }`

- [ ] **Step 1: Failing tests:**

```ts
// default orientation: world cell = position + local cell, face unchanged
it("places ports of an unturned block")
// 1x1x1 tube turned with rotatePitch: the +y/-y faces become the z faces
it("turns faces with the block")
// size [1,2,1] block after rotateRoll: cell [0,1,0] maps inside footprint() of the block
it("keeps cells of a multi-cell block inside its footprint")
// ship.test.ts: revision grows on place, remove, undo, clear
it("counts every change")
```

- [ ] **Step 2:** Run, expect failure.
- [ ] **Step 3:** Implement. Local cell center relative to block center is `cell + 0.5 - size/2`; turn it by right/up/backward, add the placed center, floor. Add a temporary "Show ports" checkbox to the view bar: a dot at `cell + 0.5 + face * 0.5`, large and small in different sizes, sorter `out` in a second color, drawn with `depthTest: false`. Recompute only when `ship.revision` changes; ignore results from an older revision that arrive late.
- [ ] **Step 4:** All checks pass.
- [ ] **Step 5:** **Stop.** Ask the user to place cargo, tubes, a curved tube, a sorter and an O2/H2 generator in several rotations and compare dots with the game.

### Task 3: Port graph

**Files:** Create `src/conveyor/graph.ts`, `src/conveyor/graph.test.ts`.

**Interfaces — Consumes:** `WorldPort`.
**Produces:** `interface Edge { to: number; small: boolean }`; `interface PortGraph { ports: WorldPort[]; edges: Edge[][] }` (indexes into `ports`, directed); `buildGraph(ports: WorldPort[]): PortGraph`.

- [ ] **Step 1: Failing tests:**

```ts
it("connects ports on facing sides of neighboring cells, both ways")
it("does not connect when only one neighbor has a port on that face")
it("does not connect ports that are not on neighboring cells")
it("connects all ports inside one block")
it("marks a connection small when either port is small")
it("lets flow pass a sorter from in to out only") // reachable(a, b) true, reachable(b, a) false
```

- [ ] **Step 2:** Run, expect failure.
- [ ] **Step 3:** Implement with a `Map` from `"cell|face"` to port index. Between blocks, edge a→b exists when `a.flow !== "in" && b.flow !== "out"`. Inside a block, edge p→q exists when `p.flow !== "out" && q.flow !== "in"`.
- [ ] **Step 4:** All checks pass.

### Task 4: Roles and the gas field

**Files:** Create `src/conveyor/roles.ts`, `src/conveyor/roles.test.ts`. Modify `src-tauri/src/se1.rs`, `src/catalog.ts`, test fixtures.

**Interfaces — Produces:**
- Rust `BlockInfo.gas: Option<String>` from `<StoredGasId><SubtypeId>` or `<FuelConverter><FuelId><SubtypeId>`; TS `gas: string | null`.
- `type Kind = "ammo" | "hydrogen" | "ice" | "oxygen" | "components" | "ore"`; `KINDS: Kind[]`
- `type Role = { supplies: boolean; uses: boolean }`; `rolesOf(info: BlockInfo): Partial<Record<Kind, Role>>`
- `type Shape = "square" | "arrow" | "diamond" | "hexagon" | "cross" | "ring" | "dot"`; `shapeOf(info: BlockInfo): Shape | null`

- [ ] **Step 1: Failing tests.** Rust: a hydrogen tank and a hydrogen thruster have `gas == Some("Hydrogen")`. TS, by `type_id`:

| type_id | supplies | uses |
|---|---|---|
| OxygenGenerator | hydrogen, oxygen | ice |
| OxygenTank, gas Hydrogen | hydrogen | |
| OxygenTank, other gas | oxygen | |
| OxygenFarm | oxygen | |
| Thrust, gas Hydrogen | | hydrogen |
| Thrust, no gas | | |
| HydrogenEngine | | hydrogen |
| Cockpit, MedicalRoom | | hydrogen, oxygen |
| SurvivalKit | | hydrogen, ore |
| AirVent, CryoChamber | | oxygen |
| Drill, Collector | ice, ore | |
| CargoContainer, ShipConnector | ice, ore, components, ammo | |
| Assembler | components, ammo | |
| Refinery | | ore |
| ShipWelder | | components |
| LargeGatlingTurret, LargeMissileTurret, InteriorTurret, SmallGatlingGun, SmallMissileLauncher, SmallMissileLauncherReload | | ammo |
| Conveyor, ConveyorConnector, ConveyorSorter | | |

Shapes: CargoContainer and OxygenTank square; ConveyorSorter arrow; OxygenGenerator, OxygenFarm, Assembler, Refinery diamond; Drill, Collector hexagon; turrets and guns cross; ShipConnector ring; any other block with a role dot; Conveyor, ConveyorConnector null.

- [ ] **Step 2:** Run, expect failure.
- [ ] **Step 3:** Implement as one lookup table. Update the spec's table if the user corrects an entry.
- [ ] **Step 4:** All checks pass.

### Task 5: Routes, and hydrogen on screen (stage 2)

**Files:** Create `src/conveyor/routes.ts`, `src/conveyor/routes.test.ts`. Modify `overlay.ts`, `viewport.ts`, `ui.ts`, `index.html`, `styles.css`.

**Interfaces — Consumes:** `PortGraph`, `rolesOf`.
**Produces:**
- `interface Segment { from: Vector; to: Vector; limited: boolean }` (grid coordinates; port points are `cell + 0.5 + face * 0.5`, joined through the block's center)
- `interface Routes { segments: Segment[]; marked: number[]; starved: number[] }` (block ids)
- `findRoutes(kind: Kind, graph: PortGraph, blocks: PlacedBlock[], options: { smallCarriesAll: boolean }): Routes`
- `ConveyorOverlay.showRoutes(routes: Map<Kind, Routes>, blocks: PlacedBlock[]): void`

- [ ] **Step 1: Failing tests** on hand-built ships:

```ts
it("draws from a supply to a user through tubes")
it("leaves out a dead-end tube")
it("links a generator and a tank with no user")
it("reports a user with no connected supply as starved, and draws nothing for its network")
it("does not feed a user behind a backwards sorter")
it("picks the shorter of two routes")
it("marks ammo segments past a small port as limited unless small carries all")
it("prefers a large-only route over a shorter small one for ammo")
it("never marks hydrogen, oxygen, ice or ore segments as limited")
it("returns empty routes for an empty ship")
```

- [ ] **Step 2:** Run, expect failure.
- [ ] **Step 3:** Implement: breadth-first search from all supplies at once over directed edges, large connections first (order by small-used, then distance). Merge each reached user's path back. Then join any supply not yet drawn to the nearest participant it can reach or be reached from. Draw hydrogen with `LineSegments2`/`LineMaterial` (dashed when `limited`), `depthTest: false`. Add a "Hydrogen" toggle to the view bar and remove no existing control.
- [ ] **Step 4:** All checks pass. Time `findRoutes` for six kinds on a generated 2,000-block ship in a test; it must stay under 200 ms.
- [ ] **Step 5:** **Stop.** Ask the user to compare a small hydrogen ship in game, including a sorter in both directions. Ask whether gas obeys sorter direction in game; if not, ignore direction for hydrogen and oxygen in `findRoutes`.

### Task 6: All kinds, side by side, markers and warning rings (stage 3)

**Files:** Modify `overlay.ts`, `ui.ts`, `index.html`, `styles.css`. Create `src/conveyor/layout.ts`, `layout.test.ts`.

**Interfaces — Produces:** `laneOffset(kind: Kind, shown: Kind[]): number` (cells); `markerPositions(blockId: number, kinds: Kind[], blocks: PlacedBlock[]): Vector[]`; `KIND_COLORS: Record<Kind, string>`.

- [ ] **Step 1: Failing tests:** one shown kind has offset 0; offsets of several kinds are distinct, 0.08 apart, centered on 0; markers of one block do not overlap.
- [ ] **Step 2:** Run, expect failure.
- [ ] **Step 3:** Implement. Offset every point by the lane value on all three axes. Markers are sprites drawn on a canvas, one per shape, tinted by kind; the arrow points along the sorter's `out` face; starved blocks get a red ring. Six toggles, each with its color, replace the single one. Remove the temporary "Show ports" checkbox and `showPorts`.
- [ ] **Step 4:** All checks pass.

### Task 7: Inspect tool

**Files:** Modify `src/editorState.ts`, `ui.ts`, `viewport.ts`, `icons.ts`, `index.html`, `routes.ts`, `routes.test.ts`.

**Interfaces — Produces:** `EditMode` gains `"inspect"`; `routesThrough(blockId: number, graph: PortGraph, blocks: PlacedBlock[], options): Map<Kind, Routes>`.

- [ ] **Step 1: Failing tests:** clicking a user shows only its supplies' paths; clicking a supply shows only paths to what it reaches; clicking a plain tube shows every network through it; clicking an unconnected block returns empty maps.
- [ ] **Step 2:** Run, expect failure.
- [ ] **Step 3:** Implement. Fourth tool button, key `4`; no ghost block in this mode; left click inspects; right click, shift and ctrl drags do nothing; `Esc` or clicking empty space returns to the toggles. Removing the inspected block (undo, clear) clears the inspection.
- [ ] **Step 4:** All checks pass.

### Task 8: Small-conveyor switch, help text and notes (stage 4)

**Files:** Modify `ui.ts`, `index.html`, `src/tutorial.ts`, `CHANGELOG.md`, `README.md`. Create `vault/Conveyor Lines.md`.

**Interfaces — Consumes:** the `smallCarriesAll` option.

- [ ] **Step 1: Failing test:** reading the stored setting gives `false` when nothing is stored or storage throws, and `true` after saving `true`. Key: `se-grid-builder.small-carries-all`.
- [ ] **Step 2:** Run, expect failure.
- [ ] **Step 3:** Add the "Small conveyors carry everything" checkbox beside the toggles; add `4` to the key list; extend the view-bar tutorial text to mention the lines; add a changelog entry with the next version number; write the vault note in plain words.
- [ ] **Step 4:** All checks pass. Check the overlay in the running app with real game data.
- [ ] **Step 5:** **Stop** for the user's final in-game check.
