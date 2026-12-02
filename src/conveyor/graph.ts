// Joins the ports of every placed block into one network: which port can pass
// things on to which. "Directed" means each connection has a direction, so a
// sorter can be one-way.

import type { WorldPort } from "./ports";

/** One step out of a port: the port it leads to (an index into `ports`). */
export interface Edge {
  to: number;
  /** Whether the step goes through a small port. */
  small: boolean;
}

export interface PortGraph {
  ports: WorldPort[];
  /** `edges[i]` lists the steps leading out of `ports[i]`. */
  edges: Edge[][];
}

/** A text key for "this side of this cell", so ports can be looked up in a Map. */
function sideKey(cell: number[], face: number[]): string {
  return `${cell.join(",")}|${face.join(",")}`;
}

export function buildGraph(ports: WorldPort[]): PortGraph {
  const edges: Edge[][] = ports.map(() => []);
  const bySide = new Map<string, number>();
  const byBlock = new Map<number, number[]>();
  ports.forEach((port, index) => {
    bySide.set(sideKey(port.cell, port.face), index);
    const own = byBlock.get(port.blockId);
    if (own) own.push(index);
    else byBlock.set(port.blockId, [index]);
  });

  const connect = (from: number, to: number) => {
    edges[from].push({ to, small: ports[from].small || ports[to].small });
  };

  ports.forEach((port, index) => {
    // Between blocks: the partner is the port on the neighboring cell that
    // faces back at this one.
    const neighbor = port.cell.map((value, axis) => value + port.face[axis]);
    const back = port.face.map((value) => 0 - value);
    const partner = bySide.get(sideKey(neighbor, back));
    if (partner !== undefined && port.flow !== "in" && ports[partner].flow !== "out") {
      connect(index, partner);
    }

    // Inside a block: from this port to the block's other ports. Things enter
    // at this port (so not a sorter's exit) and leave at the other (so not a
    // sorter's entrance).
    if (port.flow !== "out") {
      for (const other of byBlock.get(port.blockId)!) {
        if (other !== index && ports[other].flow !== "in") connect(index, other);
      }
    }
  });

  return { ports, edges };
}
