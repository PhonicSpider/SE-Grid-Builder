# Conveyor lines: design

Status: approved. "My call" marks choices that were not discussed and can be changed.

## What and why

An overlay showing the conveyor paths through a ship, one color per kind of thing:
ammo, hydrogen, ice, oxygen, components, ore. The purpose is to find supply problems
while designing, before exporting, without tracing lines through the whole ship by eye.
Inspiration: an in-game mod that draws lines over a ship.

## What you see

- **Toggles** in the top view bar, one per kind, each with its color. Several can be on.
- Lines are drawn through the hull, so nothing hides them.
- Where several kinds share a tube, their lines run side by side.
- **Inspect tool** (my call: a fourth tool button, key `4`). Clicking a block shows only the
  lines that reach that block, for the kinds it uses or supplies, whether or not their
  toggles are on. `Esc` or clicking empty space goes back to the toggles.
- **Shaped markers** sit on each block where a line reaches it, so the kind of block can
  be read from the line. Cargo squares and sorter arrows were asked for; the rest of this
  list is my call:

  | Shape | Blocks |
  |-------|--------|
  | Square | cargo containers, tanks (storage) |
  | Arrow (triangle) | sorters, pointing the way they move items |
  | Diamond | O2/H2 generators, oxygen farms, assemblers, refineries (make or process) |
  | Hexagon | drills, collectors (gather) |
  | Cross | turrets, fixed guns and launchers |
  | Hollow circle | connectors |
  | Dot | everything else that uses something (thrusters, engines, vents, medical, welders) |

  Plain conveyor tubes and junctions get no marker. A marker takes its line's color; a
  block on several lines shows one marker per line, side by side.
- A **warning ring** goes around the marker of a block that needs something and has no
  connected supply (my call).
- **"Small conveyors carry everything" switch** next to the toggles, for mods that remove
  the size limit. Off by default (my call) and remembered.
  - Off: ammo and component lines are **dashed** past a small port, meaning only the small
    items get through. Ice, ore and gases are unaffected.
  - On: everything is solid.

## Who uses and supplies what (please check)

| Kind | Supplies or stores it | Uses it |
|------|----------------------|---------|
| Hydrogen | O2/H2 generators, hydrogen tanks | hydrogen thrusters, hydrogen engines, cockpits, medical rooms, survival kits |
| Oxygen | O2/H2 generators, oxygen farms, oxygen tanks | air vents, medical rooms, cryo chambers, cockpits |
| Ice | drills, collectors, cargo containers, connectors | O2/H2 generators |
| Ore | drills, collectors, cargo containers, connectors | refineries, survival kits |
| Components | assemblers, cargo containers, connectors | welders |
| Ammo | assemblers, cargo containers, connectors | turrets, fixed guns and launchers |

Cargo containers and connectors count as supplies because the player can fill them.
Where a game definition states the gas a block stores or burns, that is used instead of
guessing from the block's name.

## Approaches

1. **Real ports (chosen).** Read each block model's port markers; blocks connect only where
   ports meet. Matches the game closely and handles small ports. More work.
2. **Touching blocks.** Any two conveyor-capable blocks that touch connect. Quick, but shows
   paths that fail in game, which defeats the purpose. Rejected.

A pre-made table of ports shipped with the app was not considered an option: the app reads
game data only from the player's own install.

## How it works

- **Ports.** Models name their markers `detector_conveyor_*` (large port),
  `detector_conveyor_small_*` (small port) and `detector_conveyorline_*` /
  `detector_conveyorline_small_*` (tube ends). `*_section_*` markers are not ports.
  Rust reads them with the existing model reader and returns, per model, each port's cell
  inside the block, the face it is on, and its size. Loaded on demand and cached.
- **Graph.** In TypeScript. Each port is turned by the block's orientation. Two ports
  connect when they are on facing sides of neighboring cells. All ports of one block are
  connected inside it. A connection counts as small if either port is small.
- **Sorters are one-way.** Lines pass a sorter only from its input side to its output
  side, so a backwards sorter shows up as a missing line and a warning ring. Which model
  side is the output, and whether gases obey this in game, are to be confirmed in stage 2
  before relying on them. The graph therefore has directed connections, and a user is
  "supplied" only if something can flow from a supply to it.
- **Paths.** For each kind and each connected network, the lines are short routes linking
  every block there that supplies, stores or uses it. A network with no supply is not
  drawn; its users get the warning ring. Tube that leads nowhere useful is not drawn.
- **Inspecting a tube** (a block that neither supplies nor uses anything) shows the lines
  of every network passing through it.
- **Updates.** Recalculated when blocks are added or removed.

## Not doing (this version)

- Paths across rotors, pistons, hinges or connectors to another grid (only the main grid loads).
- Sorter filters: a sorter passes every kind, in its one direction.
- Per-item sizes: the small-port rule applies to the whole kind, shown as dashed.
- Detecting installed mods. The switch is manual.
- Power or data lines.

## Must not

- Show a connection the ports do not support.
- Bundle any game files or port data.
- Get in the way of building when the toggles are off.

## Stages, each checked against the game before the next

1. Read ports from models; show them as dots on a selected block.
2. Connect them and draw hydrogen only.
3. Add the other five kinds, side-by-side lines and markers.
4. Add the Inspect tool and the small-conveyor switch.

## Checking

Rust tests against the real install for port counts on known blocks (cargo containers,
straight, curved and T tubes). TypeScript tests for turning ports, connecting them and
finding routes. Final check by comparing a small test ship in game.

## Left to the builder

Exact colors, line thickness, marker shapes and where the controls sit in the view bar.
