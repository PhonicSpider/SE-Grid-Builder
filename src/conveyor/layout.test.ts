import { describe, expect, it } from "vitest";
import type { Vector } from "../orientation";
import { KIND_COLORS, laneOffset, markersFor, screenAngle } from "./layout";
import { KINDS, type Kind } from "./roles";
import type { Routes } from "./routes";

const routes = (marked: number[], starved: number[] = []): Routes => ({ segments: [], marked, starved });

describe("KIND_COLORS", () => {
  it("gives every kind its own color", () => {
    expect(new Set(KINDS.map((kind) => KIND_COLORS[kind])).size).toBe(KINDS.length);
  });
});

describe("laneOffset", () => {
  it("is zero when only one kind is shown", () => {
    expect(laneOffset("ore", ["ore"])).toBe(0);
  });

  it("spreads several kinds 0.08 apart around zero, whatever order they were switched on", () => {
    const shown: Kind[] = ["ore", "ammo", "oxygen"];
    expect(["ammo", "oxygen", "ore"].map((kind) => laneOffset(kind as Kind, shown))).toEqual([-0.08, 0, 0.08]);
    expect(laneOffset("ammo", ["ammo", "ore"])).toBeCloseTo(-0.04);
    expect(laneOffset("ore", ["ammo", "ore"])).toBeCloseTo(0.04);
  });
});

describe("markersFor", () => {
  const CENTER: Vector = [0.5, 0.5, 0.5];
  const EAST: Vector = [1, 0.5, 0.5];
  const WEST: Vector = [0, 0.5, 0.5];
  const centers = new Map<number, Vector>([[7, CENTER]]);

  /** Routes whose only block is number 7, with a line from its middle to each given point. */
  const lines = (...ends: Vector[]): Routes => ({
    segments: ends.map((to) => ({ from: CENTER, to, limited: false })),
    marked: [7],
    starved: [],
  });

  const distance = (a: Vector, b: Vector) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  /** How far a point is from the nearest piece of one kind's line, as drawn in its lane. */
  function offLine(point: Vector, kind: Kind, all: Map<Kind, Routes>): number {
    const lane = laneOffset(kind, [...all.keys()]);
    return Math.min(
      ...all.get(kind)!.segments.map(({ from, to }) => {
        const start = from.map((value) => value + lane) as Vector;
        const along = to.map((value, axis) => value - from[axis]) as Vector;
        const share =
          along.reduce((sum, part, axis) => sum + part * (point[axis] - start[axis]), 0) /
          along.reduce((sum, part) => sum + part * part, 0);
        const clamped = Math.min(1, Math.max(0, share));
        return distance(point, start.map((value, axis) => value + along[axis] * clamped) as Vector);
      }),
    );
  }

  it("puts a lone marker at the block's middle", () => {
    expect(markersFor(new Map([["ore", lines(EAST)]]), centers)).toEqual([
      { blockId: 7, kind: "ore", starved: false, position: CENTER, crowded: false },
    ]);
  });

  it("puts the marker of a block that is only on a backup along that backup", () => {
    const backupOnly: Routes = { segments: [], backups: lines(EAST).segments, marked: [7], starved: [] };
    const all = new Map<Kind, Routes>([
      ["ammo", lines(EAST)],
      ["ore", backupOnly],
    ]);

    const ore = markersFor(all, centers).find((marker) => marker.kind === "ore")!;

    // On the line (stepped along it), not stacked above the block like a lineless warning.
    expect(ore.position[0]).toBeGreaterThan(0.7);
    expect(ore.position[1]).toBeCloseTo(0.5 + laneOffset("ore", ["ammo", "ore"]));
  });

  it("puts every marker on its own kind's line, so it stays there from any angle", () => {
    const all = new Map<Kind, Routes>([
      ["ore", lines(WEST)],
      ["ammo", lines(EAST, WEST)],
      ["ice", lines([0.5, 1, 0.5])],
    ]);

    const markers = markersFor(all, centers);

    expect(markers.map((marker) => marker.kind)).toEqual(["ammo", "ice", "ore"]);
    for (const marker of markers) expect(offLine(marker.position, marker.kind, all), marker.kind).toBeCloseTo(0);
    expect(markers.every((marker) => marker.crowded)).toBe(true);
  });

  it("keeps markers apart even when five kinds share one short line", () => {
    for (const end of [EAST, WEST]) {
      const all = new Map<Kind, Routes>(KINDS.slice(0, 5).map((kind) => [kind, lines(end)]));

      const markers = markersFor(all, centers);

      for (const [index, marker] of markers.entries()) {
        expect(offLine(marker.position, marker.kind, all)).toBeCloseTo(0);
        for (const other of markers.slice(index + 1)) {
          // Apart along the line itself, so they are apart seen from the side too.
          expect(Math.abs(marker.position[0] - other.position[0])).toBeGreaterThan(0.1);
        }
      }
    }
  });

  it("gives a starved block a warning marker even though no line reaches it", () => {
    expect(markersFor(new Map([["hydrogen", routes([], [7])]]), centers)).toEqual([
      { blockId: 7, kind: "hydrogen", starved: true, position: CENTER, crowded: false },
    ]);
  });

  it("stacks the rings of a block that is short of two things", () => {
    const markers = markersFor(
      new Map<Kind, Routes>([
        ["hydrogen", routes([], [7])],
        ["oxygen", routes([], [7])],
      ]),
      centers,
    );

    expect(distance(markers[0].position, markers[1].position)).toBeGreaterThan(0.25);
  });
});

describe("screenAngle", () => {
  const center = { x: 0, y: 0 };

  it("is zero for straight up, and turns an up-pointing picture toward the target", () => {
    expect(screenAngle(center, { x: 0, y: 1 }, 1)).toBeCloseTo(0);
    expect(screenAngle(center, { x: 1, y: 0 }, 1)).toBeCloseTo(-Math.PI / 2);
    expect(screenAngle(center, { x: -1, y: 0 }, 1)).toBeCloseTo(Math.PI / 2);
  });

  it("allows for a screen that is wider than it is tall", () => {
    // Half as far sideways as up, on a screen twice as wide: a 45 degree slope.
    expect(screenAngle(center, { x: 0.5, y: 1 }, 2)).toBeCloseTo(-Math.PI / 4);
  });

  it("has no answer when the direction points straight at the viewer", () => {
    expect(screenAngle(center, center, 1)).toBeNull();
  });
});
