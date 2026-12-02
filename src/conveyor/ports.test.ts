import { describe, expect, it } from "vitest";
import type { BlockInfo } from "../catalog";
import { DEFAULT_ORIENTATION, orientationAxes, rotatePitch, rotateRoll, rotateYaw, type Orientation } from "../orientation";
import { Ship, type PlacedBlock } from "../ship";
import { portPoint, toWorldPorts, type Port } from "./ports";

function info(size: [number, number, number]): BlockInfo {
  return {
    type_id: "Conveyor",
    subtype_id: "Test",
    display_name: "Test",
    categories: [],
    category_positions: [],
    definition_order: 0,
    grid_position: null,
    variant_group: null,
    variant_position: 0,
    cube_size: "Large",
    size,
    icon: null,
    shown_in_game_menu: true,
    model: null,
    model_offset: [0, 0, 0],
    cube_topology: null,
    side_models: [],
    gas: null,
  };
}

function placed(size: [number, number, number], orientation: Orientation, position: [number, number, number]): PlacedBlock {
  return { id: 7, info: info(size), position, orientation, color: [0, 0, 0] as never, skin: null };
}

const port = (cell: [number, number, number], face: [number, number, number]): Port => ({
  cell,
  face,
  small: false,
  flow: "both",
});

/** Every distinct orientation a block can be turned to. */
function allOrientations(): Orientation[] {
  const found = new Map<string, Orientation>();
  const queue: Orientation[] = [DEFAULT_ORIENTATION];
  while (queue.length > 0) {
    const next = queue.pop()!;
    const key = `${next.forward},${next.up}`;
    if (found.has(key)) continue;
    found.set(key, next);
    queue.push(rotateYaw(next), rotatePitch(next), rotateRoll(next));
  }
  return [...found.values()];
}

describe("toWorldPorts", () => {
  it("places ports of an unturned block", () => {
    const [result] = toWorldPorts(placed([1, 1, 1], DEFAULT_ORIENTATION, [3, 0, -2]), [port([0, 0, 0], [1, 0, 0])]);
    expect(result).toMatchObject({ blockId: 7, cell: [3, 0, -2], face: [1, 0, 0] });
  });

  it("turns faces with the block", () => {
    const orientation = rotatePitch(DEFAULT_ORIENTATION);
    const [result] = toWorldPorts(placed([1, 1, 1], orientation, [0, 0, 0]), [port([0, 0, 0], [0, 1, 0])]);
    expect(result.face).toEqual(orientationAxes(orientation).up);
    expect(result.face[1]).toBe(0);
  });

  it("keeps cells of a multi-cell block inside its footprint, facing outward, in every orientation", () => {
    const ship = new Ship();
    for (const orientation of allOrientations()) {
      const block = placed([1, 2, 3], orientation, [5, 5, 5]);
      const covered = ship.cellsCovered(block.info, block.position, orientation).map(String);
      // The far corner cell, with a port on its top.
      const [result] = toWorldPorts(block, [port([0, 1, 2], [0, 1, 0])]);
      expect(covered).toContain(String(result.cell));
      const outside = result.cell.map((value, axis) => value + result.face[axis]);
      expect(covered).not.toContain(String(outside));
    }
    expect(allOrientations()).toHaveLength(24);
  });
});

describe("portPoint", () => {
  it("sits in the middle of the cell face", () => {
    const [result] = toWorldPorts(placed([1, 1, 1], DEFAULT_ORIENTATION, [1, 2, 3]), [port([0, 0, 0], [0, -1, 0])]);
    expect(portPoint(result)).toEqual([1.5, 2, 3.5]);
  });
});
