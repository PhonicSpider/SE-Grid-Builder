# Conveyor Lines

Colored lines over the ship showing what can move where. Switches are in the top bar; the Inspect tool (key 4) shows one block's lines.

## Reading the picture

| Shape | Block |
|-------|-------|
| Square | cargo container, tank |
| Triangle | sorter, pointing the way items move |
| Diamond | O2/H2 generator, oxygen farm, assembler, refinery |
| Hexagon | drill, collector |
| Cross | turret, fixed gun or launcher |
| Hollow circle | connector |
| Dot | anything else that uses something (thruster, engine, vent, welder) |

A thin faded line is a backup: another way the same items could travel. A stretch with only a thick line has no way round. "Show backup lines" switches them off.

A red ring means the block needs that thing and nothing connected can supply it. A dashed line means only small items get that far.

Each marker sits on its own line, so it stays there however the camera is turned. A block with several markers steps them outward from its middle. Looking straight down a line they cover each other.

## Where the ports come from

Each block model in the game has invisible named points called "dummies". The app reads them from your install (see [[MWM Model Format]]):

- `detector_conveyor_*` and `detector_conveyorline_*` are large ports.
- The same with `_small_` are small ports.
- `_in_` and `_out_` mark the two ends of a sorter.
- Names containing `section` are not ports.

The point sits on a face of the block. Large grid cells are 2.5 m and small grid cells 0.5 m, which is how a point in meters becomes a cell and a face.

## How a line is worked out

1. `ports.ts` turns each block's ports to match how the block is placed.
2. `graph.ts` connects two ports when they face each other across neighboring cells. Ports inside one block are all connected, except that a sorter only passes things from in to out.
3. `roles.ts` says which block types supply and use each kind. This table is the app's own judgement, not read from the game.
4. `routes.ts` finds short paths from supplies to users. Tube that leads nowhere gets no line.
5. `backups.ts` finds the other ways round: connections on a route that visits no block twice (a "biconnected component"). Dead ends and loops hanging off by one block do not count.
6. `layout.ts` and `overlay.ts` draw them.

## Checked in game

- Port positions match.
- Hydrogen lines match, including through a sorter.
- All six line colors, the markers and the Inspect tool look right (2026-11-27).
- Markers stay on their lines as the camera turns (2026-11-27, after the placement fix).

## Not handled

- Rotors, pistons, hinges and connectors to another grid.
- Backup lines: nothing is simulated as destroyed. Not yet checked against a ship in game.
- Sorter filters: a sorter passes every kind in its one direction.
- Sizes of single items: the small-port rule covers all of ammo and all of components.
- Mods are not detected; use the "Small conveyors carry everything" box.
