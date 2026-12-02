// Conveyor ports on the front-end: loading them, and turning them from a block's
// own axes into the ship's grid. The Rust side (conveyor.rs) reads them from
// the markers inside each block's model.

import { invoke } from "@tauri-apps/api/core";
import { isDesktopApp, type BlockInfo } from "../catalog";
import { footprint, orientationAxes, type Vector } from "../orientation";
import type { PlacedBlock } from "../ship";

/** Mirrors the Rust struct `Port`: described in the block's own axes. */
export interface Port {
  /** The cell inside the block, counted from its lowest corner. */
  cell: Vector;
  /** The side of that cell the port is on, as a unit step. */
  face: Vector;
  small: boolean;
  /** "in" and "out" are a sorter's one-way ports. */
  flow: "both" | "in" | "out";
}

/** A port of a placed block: `cell` and `face` are in the ship's grid. */
export interface WorldPort extends Port {
  blockId: number;
}

/** Turns a block's ports by the way the block is placed. */
export function toWorldPorts(block: PlacedBlock, ports: Port[]): WorldPort[] {
  const { size } = block.info;
  const covered = footprint(size, block.orientation);
  const { right, up, backward } = orientationAxes(block.orientation);
  /** A step in the block's own axes, turned into the ship's axes. */
  const turn = ([x, y, z]: Vector): Vector =>
    // `+ 0` turns -0 into 0, so cells compare and print cleanly.
    [0, 1, 2].map((axis) => right[axis] * x + up[axis] * y + backward[axis] * z + 0) as Vector;

  return ports.map((port) => {
    // Work from the block's middle, which turning leaves in place.
    const fromMiddle = turn(port.cell.map((value, axis) => value + 0.5 - size[axis] / 2) as Vector);
    const cell = fromMiddle.map((value, axis) =>
      Math.floor(block.position[axis] + covered[axis] / 2 + value),
    ) as Vector;
    return { ...port, blockId: block.id, cell, face: turn(port.face) };
  });
}

/** Where a port sits in the 3D view: the middle of that face of its cell. */
export function portPoint(port: Port): Vector {
  return port.cell.map((value, axis) => value + 0.5 + port.face[axis] * 0.5) as Vector;
}

/** Ports already read, by model (a read still in progress is remembered too). */
const cache = new Map<string, Promise<Port[]>>();

/**
 * The ports of a block type. Empty for blocks without a model (armor) and in a
 * plain browser. Rejects if the model cannot be read; that is not remembered,
 * so a later call tries again.
 */
export function loadPorts(info: BlockInfo): Promise<Port[]> {
  if (!info.model || !isDesktopApp()) return Promise.resolve([]);
  const key = [info.model, info.size, info.cube_size, info.model_offset].join("|");
  let result = cache.get(key);
  if (!result) {
    result = invoke<Port[]>("load_block_ports", {
      modelPath: info.model,
      size: info.size,
      cubeSize: info.cube_size,
      modelOffset: info.model_offset,
    });
    cache.set(key, result);
    result.catch(() => cache.delete(key));
  }
  return result;
}
