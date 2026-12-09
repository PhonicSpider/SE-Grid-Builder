import { describe, expect, it } from "vitest";
import type { BlockInfo } from "../catalog";
import { DEFAULT_ORIENTATION, type Vector } from "../orientation";
import type { PlacedBlock } from "../ship";
import { buildGraph } from "./graph";
import type { WorldPort } from "./ports";
import { KINDS, type Kind } from "./roles";
import { findRoutes, routesThrough, type Routes } from "./routes";

const EAST: Vector = [1, 0, 0];
const WEST: Vector = [-1, 0, 0];
const UP: Vector = [0, 1, 0];
const DOWN: Vector = [0, -1, 0];
const SOUTH: Vector = [0, 0, 1];
const NORTH: Vector = [0, 0, -1];
const ALL = [EAST, WEST, UP, DOWN, SOUTH, NORTH];

interface Side {
  face: Vector;
  small?: boolean;
  flow?: WorldPort["flow"];
}

/** A ship of one-cell blocks, built by hand. */
class TestShip {
  blocks: PlacedBlock[] = [];
  ports: WorldPort[] = [];

  add(typeId: string, cell: Vector, sides: Array<Vector | Side>, gas: string | null = null): number {
    const id = this.blocks.length + 1;
    const info = { type_id: typeId, gas, size: [1, 1, 1] } as BlockInfo;
    this.blocks.push({ id, info, position: cell, orientation: DEFAULT_ORIENTATION, color: [0, 0, 0] as never, skin: null });
    for (const side of sides) {
      const { face, small = false, flow = "both" } = Array.isArray(side) ? { face: side } : side;
      this.ports.push({ blockId: id, cell, face, small, flow });
    }
    return id;
  }

  tube(cell: Vector, ...sides: Array<Vector | Side>): number {
    return this.add("Conveyor", cell, sides);
  }

  routes(kind: Kind, smallCarriesAll = false): Routes {
    return findRoutes(kind, buildGraph(this.ports), this.blocks, { smallCarriesAll });
  }
}

/** The cells (by their x, y, z) that have at least one line in them. */
function cellsDrawn(routes: Routes): string[] {
  const cells = new Set<string>();
  for (const { from, to } of routes.segments) {
    cells.add(from.map((value, axis) => Math.floor((value + to[axis]) / 2)).join(","));
  }
  return [...cells].sort();
}

const generator = (ship: TestShip, cell: Vector, ...sides: Array<Vector | Side>) =>
  ship.add("OxygenGenerator", cell, sides);
const tank = (ship: TestShip, cell: Vector, ...sides: Array<Vector | Side>) =>
  ship.add("OxygenTank", cell, sides, "Hydrogen");
const thruster = (ship: TestShip, cell: Vector, ...sides: Array<Vector | Side>) =>
  ship.add("Thrust", cell, sides, "Hydrogen");
const cargo = (ship: TestShip, cell: Vector, ...sides: Array<Vector | Side>) => ship.add("CargoContainer", cell, sides);
const turret = (ship: TestShip, cell: Vector, ...sides: Array<Vector | Side>) =>
  ship.add("LargeGatlingTurret", cell, sides);

describe("findRoutes", () => {
  it("draws from a supply to a user through tubes", () => {
    const ship = new TestShip();
    const supply = generator(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, EAST);
    const user = thruster(ship, [2, 0, 0], WEST);

    const routes = ship.routes("hydrogen");

    expect(routes.starved).toEqual([]);
    expect(routes.marked.sort()).toEqual([supply, user]);
    // Center to face, through the tube, face to center.
    expect(routes.segments).toHaveLength(4);
    expect(routes.segments).toContainEqual({ from: [0.5, 0.5, 0.5], to: [1, 0.5, 0.5], limited: false });
    expect(routes.segments).toContainEqual({ from: [2.5, 0.5, 0.5], to: [2, 0.5, 0.5], limited: false });
    expect(cellsDrawn(routes)).toEqual(["0,0,0", "1,0,0", "2,0,0"]);
  });

  it("leaves out a dead-end tube", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, EAST, UP);
    ship.tube([1, 1, 0], DOWN, UP);
    thruster(ship, [2, 0, 0], WEST);

    const routes = ship.routes("hydrogen");

    expect(cellsDrawn(routes)).toEqual(["0,0,0", "1,0,0", "2,0,0"]);
    expect(routes.segments).toHaveLength(4); // nothing toward the branch
  });

  it("links a generator and a tank with no user", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, EAST);
    tank(ship, [2, 0, 0], WEST);

    expect(cellsDrawn(ship.routes("hydrogen"))).toEqual(["0,0,0", "1,0,0", "2,0,0"]);
  });

  it("links two fed groups that share a network", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    thruster(ship, [1, 1, 0], DOWN);
    ship.tube([1, 0, 0], WEST, EAST, UP);
    ship.tube([2, 0, 0], WEST, EAST);
    ship.tube([3, 0, 0], WEST, EAST, UP);
    thruster(ship, [3, 1, 0], DOWN);
    generator(ship, [4, 0, 0], WEST);

    expect(cellsDrawn(ship.routes("hydrogen"))).toContain("2,0,0");
  });

  it("links supplies separated by a one-way sorter", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    ship.add("ConveyorSorter", [1, 0, 0], [
      { face: WEST, flow: "in" },
      { face: EAST, flow: "out" },
    ]);
    tank(ship, [2, 0, 0], WEST);

    expect(cellsDrawn(ship.routes("hydrogen"))).toEqual(["0,0,0", "1,0,0", "2,0,0"]);
  });

  it("reports a user with no connected supply as starved, and draws nothing for its network", () => {
    const ship = new TestShip();
    const user = thruster(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST);
    generator(ship, [5, 0, 0], EAST); // not connected

    const routes = ship.routes("hydrogen");

    expect(routes.starved).toEqual([user]);
    expect(routes.segments).toEqual([]);
    expect(routes.marked).toEqual([]);
  });

  it("does not call a block with no ports starved", () => {
    const ship = new TestShip();
    thruster(ship, [0, 0, 0]);

    expect(ship.routes("hydrogen").starved).toEqual([]);
  });

  it("does not feed a user behind a backwards sorter", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    const sorter = ship.add("ConveyorSorter", [1, 0, 0], [
      { face: WEST, flow: "out" },
      { face: EAST, flow: "in" },
    ]);
    const user = thruster(ship, [2, 0, 0], WEST);

    const routes = ship.routes("hydrogen");

    expect(routes.starved).toEqual([user]);
    expect(routes.segments).toEqual([]);
    expect(routes.marked).not.toContain(sorter);
  });

  it("marks a sorter that a line passes", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    const sorter = ship.add("ConveyorSorter", [1, 0, 0], [
      { face: WEST, flow: "in" },
      { face: EAST, flow: "out" },
    ]);
    thruster(ship, [2, 0, 0], WEST);

    expect(ship.routes("hydrogen").marked).toContain(sorter);
  });

  it("picks the shorter of two routes", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST, UP);
    // Straight along the bottom (1 tube)...
    ship.tube([1, 0, 0], WEST, EAST);
    thruster(ship, [2, 0, 0], WEST, UP);
    // ...or over the top (3 tubes).
    ship.tube([0, 1, 0], DOWN, EAST);
    ship.tube([1, 1, 0], WEST, EAST);
    ship.tube([2, 1, 0], WEST, DOWN);

    expect(cellsDrawn(ship.routes("hydrogen"))).toEqual(["0,0,0", "1,0,0", "2,0,0"]);
  });

  /** A cargo container feeding a turret through one small joint. */
  function smallJoint(): TestShip {
    const ship = new TestShip();
    cargo(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, { face: EAST, small: true });
    turret(ship, [2, 0, 0], { face: WEST, small: true });
    return ship;
  }

  it("marks ammo segments past a small port as limited unless small carries all", () => {
    const limited = smallJoint().routes("ammo").segments;
    expect(limited).toContainEqual({ from: [0.5, 0.5, 0.5], to: [1, 0.5, 0.5], limited: false });
    expect(limited).toContainEqual({ from: [2.5, 0.5, 0.5], to: [2, 0.5, 0.5], limited: true });

    expect(smallJoint().routes("ammo", true).segments.some((segment) => segment.limited)).toBe(false);
  });

  it("prefers a large-only route over a shorter small one for ammo", () => {
    const ship = new TestShip();
    cargo(ship, [0, 0, 0], { face: EAST, small: true }, UP);
    turret(ship, [1, 0, 0], { face: WEST, small: true }, UP);
    ship.tube([0, 1, 0], DOWN, EAST);
    ship.tube([1, 1, 0], WEST, DOWN);

    const routes = ship.routes("ammo");

    expect(cellsDrawn(routes)).toContain("0,1,0");
    expect(routes.segments.some((segment) => segment.limited)).toBe(false);
  });

  it("never marks hydrogen, oxygen, ice or ore segments as limited", () => {
    const pairs: Array<[Kind, string, string | null, string, string | null]> = [
      ["hydrogen", "OxygenGenerator", null, "Thrust", "Hydrogen"],
      ["oxygen", "OxygenGenerator", null, "AirVent", null],
      ["ice", "CargoContainer", null, "OxygenGenerator", null],
      ["ore", "CargoContainer", null, "Refinery", null],
    ];
    for (const [kind, supplyType, supplyGas, userType, userGas] of pairs) {
      const ship = new TestShip();
      ship.add(supplyType, [0, 0, 0], [{ face: EAST, small: true }], supplyGas);
      ship.add(userType, [1, 0, 0], [{ face: WEST, small: true }], userGas);

      const { segments } = ship.routes(kind);

      expect(segments.length, kind).toBeGreaterThan(0);
      expect(segments.some((segment) => segment.limited), kind).toBe(false);
    }
  });

  it("returns empty routes for an empty ship", () => {
    expect(new TestShip().routes("hydrogen")).toEqual({ segments: [], marked: [], starved: [] });
  });

  it("stays quick on a 2,000-block ship", () => {
    const ship = new TestShip();
    // A solid 10 x 10 x 20 block of junctions with machines scattered through it.
    const types: Array<[string, string | null]> = [
      ["CargoContainer", null],
      ["OxygenGenerator", null],
      ["Thrust", "Hydrogen"],
      ["LargeGatlingTurret", null],
      ["Refinery", null],
      ["ShipWelder", null],
    ];
    let index = 0;
    for (let x = 0; x < 10; x++) {
      for (let y = 0; y < 10; y++) {
        for (let z = 0; z < 20; z++) {
          const [type, gas] = index % 7 === 0 ? types[(index / 7) % types.length] : ["Conveyor", null];
          ship.add(type as string, [x, y, z], ALL, gas);
          index++;
        }
      }
    }
    expect(ship.blocks).toHaveLength(2000);
    const graph = buildGraph(ship.ports);

    const allKinds = () => {
      for (const kind of KINDS) findRoutes(kind, graph, ship.blocks, { smallCarriesAll: false });
    };
    // One run first: the very first is slowed by JavaScript compiling the code
    // (and by the other tests running alongside), which made the timing flaky.
    allKinds();

    const started = performance.now();
    allKinds();

    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe("routesThrough", () => {
  const inspect = (ship: TestShip, blockId: number) =>
    routesThrough(blockId, buildGraph(ship.ports), ship.blocks, { smallCarriesAll: false });

  /** A generator feeding two thrusters off one junction. */
  function twoThrusters() {
    const ship = new TestShip();
    const supply = generator(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, EAST, UP);
    const near = thruster(ship, [2, 0, 0], WEST);
    const above = thruster(ship, [1, 1, 0], DOWN);
    return { ship, supply, near, above };
  }

  it("shows only its supplies' paths for a user", () => {
    const { ship, supply, near } = twoThrusters();

    const found = inspect(ship, near);

    expect([...found.keys()]).toEqual(["hydrogen"]);
    expect(cellsDrawn(found.get("hydrogen")!)).toEqual(["0,0,0", "1,0,0", "2,0,0"]);
    expect(found.get("hydrogen")!.marked.sort()).toEqual([supply, near]);
  });

  it("shows every supply a user can draw from", () => {
    const { ship, near } = twoThrusters();
    ship.tube([3, 0, 0], WEST, EAST);
    generator(ship, [4, 0, 0], WEST);
    ship.ports.push({ blockId: near, cell: [2, 0, 0], face: EAST, small: false, flow: "both" });

    expect(cellsDrawn(inspect(ship, near).get("hydrogen")!)).toContain("4,0,0");
  });

  it("shows only paths to what a supply reaches", () => {
    const { ship, supply, near, above } = twoThrusters();
    // A second thruster behind a backwards sorter, which the supply cannot reach.
    ship.ports.push({ blockId: supply, cell: [0, 0, 0], face: WEST, small: false, flow: "both" });
    ship.add("ConveyorSorter", [-1, 0, 0], [
      { face: EAST, flow: "out" },
      { face: WEST, flow: "in" },
    ]);
    thruster(ship, [-2, 0, 0], EAST);

    const routes = inspect(ship, supply).get("hydrogen")!;

    expect(cellsDrawn(routes)).toEqual(["0,0,0", "1,0,0", "1,1,0", "2,0,0"]);
    expect(routes.marked.sort()).toEqual([supply, near, above]);
    expect(routes.starved).toEqual([]);
  });

  it("shows every network through a plain tube, and no other", () => {
    const ship = new TestShip();
    cargo(ship, [0, 0, 0], EAST);
    const tube = ship.tube([1, 0, 0], WEST, EAST, UP);
    generator(ship, [2, 0, 0], WEST, EAST);
    thruster(ship, [3, 0, 0], WEST);
    turret(ship, [1, 1, 0], DOWN);
    cargo(ship, [0, 5, 0], EAST); // a separate ammo network
    turret(ship, [1, 5, 0], WEST);

    const found = inspect(ship, tube);

    expect([...found.keys()].sort()).toEqual(["ammo", "hydrogen", "ice"]);
    expect(cellsDrawn(found.get("ammo")!)).toEqual(["0,0,0", "1,0,0", "1,1,0"]);
  });

  it("returns nothing for a block with no connection", () => {
    const ship = new TestShip();
    const lonely = cargo(ship, [0, 0, 0], EAST);
    const tube = ship.tube([5, 0, 0], WEST, EAST);

    expect(inspect(ship, lonely).size).toBe(0);
    expect(inspect(ship, tube).size).toBe(0);
    expect(inspect(ship, 99).size).toBe(0);
  });

  it("flags a user that has no connected supply", () => {
    const ship = new TestShip();
    const user = thruster(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST);

    expect(inspect(ship, user).get("hydrogen")).toEqual({ segments: [], marked: [], starved: [user] });
  });

  it("dashes only the part past a small port", () => {
    const ship = new TestShip();
    cargo(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, { face: EAST, small: true });
    const gun = turret(ship, [2, 0, 0], { face: WEST, small: true });

    const { segments } = inspect(ship, gun).get("ammo")!;

    expect(segments).toContainEqual({ from: [0.5, 0.5, 0.5], to: [1, 0.5, 0.5], limited: false });
    expect(segments).toContainEqual({ from: [2.5, 0.5, 0.5], to: [2, 0.5, 0.5], limited: true });
  });
});

describe("backup lines", () => {
  const options = { smallCarriesAll: false, backups: true };
  const all = (ship: TestShip, kind: Kind = "hydrogen") =>
    findRoutes(kind, buildGraph(ship.ports), ship.blocks, options);
  const inspect = (ship: TestShip, blockId: number) =>
    routesThrough(blockId, buildGraph(ship.ports), ship.blocks, options).get("hydrogen")!;
  /** The cells that have a faded backup line in them. */
  const backupCells = (routes: Routes) => cellsDrawn({ ...routes, segments: routes.backups ?? [] });

  const TOP = ["0,1,0", "1,1,0", "2,1,0"];

  /** A generator feeding a thruster straight along the bottom, with a longer way over the top. */
  function loop() {
    const ship = new TestShip();
    const supply = generator(ship, [0, 0, 0], EAST, UP);
    ship.tube([1, 0, 0], WEST, EAST);
    const user = thruster(ship, [2, 0, 0], WEST, UP);
    ship.tube([0, 1, 0], DOWN, EAST);
    ship.tube([1, 1, 0], WEST, EAST);
    ship.tube([2, 1, 0], WEST, DOWN);
    return { ship, supply, user };
  }

  it("shows the second way round, and leaves the direct line as it was", () => {
    const routes = all(loop().ship);

    expect(cellsDrawn(routes)).toEqual(["0,0,0", "1,0,0", "2,0,0"]);
    // The supply and user blocks have backup pieces too: the ones going up.
    expect(backupCells(routes)).toEqual(["0,0,0", ...TOP.slice(0, 1), "1,1,0", "2,0,0", "2,1,0"].sort());
    expect(routes.backups).toHaveLength(8);
  });

  it("gives no backups unless asked", () => {
    expect(loop().ship.routes("hydrogen").backups).toBeUndefined();
  });

  it("does not count a dead end", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, EAST, UP);
    ship.tube([1, 1, 0], DOWN, UP);
    thruster(ship, [2, 0, 0], WEST);

    expect(all(ship).backups ?? []).toEqual([]);
  });

  it("does not count a loop hanging off the line by one block", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, EAST, UP, SOUTH);
    thruster(ship, [2, 0, 0], WEST);
    // A square of tube that starts and ends at the junction.
    ship.tube([1, 1, 0], DOWN, SOUTH);
    ship.tube([1, 1, 1], NORTH, DOWN);
    ship.tube([1, 0, 1], UP, NORTH);

    expect(all(ship).backups ?? []).toEqual([]);
  });

  it("does not count a way round through a sorter that points the wrong way", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, EAST, UP);
    ship.tube([2, 0, 0], WEST, EAST, UP);
    thruster(ship, [3, 0, 0], WEST);
    // Over the top, but the sorter only lets things travel back toward the supply.
    ship.add("ConveyorSorter", [1, 1, 0], [
      { face: DOWN, flow: "out" },
      { face: EAST, flow: "in" },
    ]);
    ship.tube([2, 1, 0], WEST, DOWN);

    expect(all(ship).backups ?? []).toEqual([]);
  });

  it("counts a way round through a sorter that points the right way", () => {
    const ship = new TestShip();
    generator(ship, [0, 0, 0], EAST);
    ship.tube([1, 0, 0], WEST, EAST, UP);
    ship.tube([2, 0, 0], WEST, EAST, UP);
    thruster(ship, [3, 0, 0], WEST);
    const sorter = ship.add("ConveyorSorter", [1, 1, 0], [
      { face: DOWN, flow: "in" },
      { face: EAST, flow: "out" },
    ]);
    ship.tube([2, 1, 0], WEST, DOWN);

    const routes = all(ship);

    expect(backupCells(routes)).toContain("2,1,0");
    expect(routes.marked).toContain(sorter); // so its arrow shows which way
  });

  it("dashes a backup that only small items can use", () => {
    const ship = new TestShip();
    cargo(ship, [0, 0, 0], EAST, { face: UP, small: true });
    turret(ship, [1, 0, 0], WEST, { face: UP, small: true });
    ship.tube([0, 1, 0], { face: DOWN, small: true }, { face: EAST, small: true });
    ship.tube([1, 1, 0], { face: WEST, small: true }, { face: DOWN, small: true });

    const backups = all(ship, "ammo").backups!;

    const upper = backups.filter((segment) => segment.from[1] === 1.5);
    expect(upper).toHaveLength(4);
    expect(upper.every((segment) => segment.limited)).toBe(true);
  });

  it("shows the second way to an inspected user", () => {
    const { ship, user } = loop();

    expect(backupCells(inspect(ship, user))).toContain("1,1,0");
  });

  it("shows the second way from an inspected supply", () => {
    const { ship, supply } = loop();

    expect(backupCells(inspect(ship, supply))).toContain("1,1,0");
  });

  it("leaves another user's loop out when one user is inspected", () => {
    const { ship } = loop();
    // A second thruster on a stub off the supply, with no way round to it.
    ship.ports.push({ blockId: 1, cell: [0, 0, 0], face: WEST, small: false, flow: "both" });
    const lone = thruster(ship, [-1, 0, 0], EAST);

    expect(inspect(ship, lone).backups ?? []).toEqual([]);
  });
});
