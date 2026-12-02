import { describe, expect, it } from "vitest";
import type { Vector } from "../orientation";
import { buildGraph, type PortGraph } from "./graph";
import type { WorldPort } from "./ports";

function port(
  blockId: number,
  cell: Vector,
  face: Vector,
  extra: Partial<Pick<WorldPort, "small" | "flow">> = {},
): WorldPort {
  return { blockId, cell, face, small: false, flow: "both", ...extra };
}

/** Whether flow can get from port `from` to port `to`. */
function reachable(graph: PortGraph, from: number, to: number): boolean {
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length > 0) {
    for (const edge of graph.edges[queue.shift()!]) {
      if (!seen.has(edge.to)) {
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
  }
  return seen.has(to);
}

const EAST: Vector = [1, 0, 0];
const WEST: Vector = [-1, 0, 0];
const UP: Vector = [0, 1, 0];

describe("buildGraph", () => {
  it("connects ports on facing sides of neighboring cells, both ways", () => {
    const graph = buildGraph([port(1, [0, 0, 0], EAST), port(2, [1, 0, 0], WEST)]);
    expect(graph.edges[0]).toEqual([{ to: 1, small: false }]);
    expect(graph.edges[1]).toEqual([{ to: 0, small: false }]);
  });

  it("does not connect when only one neighbor has a port on that face", () => {
    const graph = buildGraph([port(1, [0, 0, 0], EAST), port(2, [1, 0, 0], UP)]);
    expect(graph.edges).toEqual([[], []]);
  });

  it("does not connect ports that are not on neighboring cells", () => {
    const graph = buildGraph([port(1, [0, 0, 0], EAST), port(2, [2, 0, 0], WEST)]);
    expect(graph.edges).toEqual([[], []]);
  });

  it("connects all ports inside one block", () => {
    const graph = buildGraph([port(1, [0, 0, 0], EAST), port(1, [0, 0, 0], WEST), port(1, [0, 1, 0], UP)]);
    expect(graph.edges.map((edges) => edges.length)).toEqual([2, 2, 2]);
  });

  it("marks a connection small when either port is small", () => {
    const graph = buildGraph([port(1, [0, 0, 0], EAST, { small: true }), port(2, [1, 0, 0], WEST)]);
    expect(graph.edges[0]).toEqual([{ to: 1, small: true }]);
    expect(graph.edges[1]).toEqual([{ to: 0, small: true }]);
  });

  it("lets flow pass a sorter from in to out only", () => {
    // tube (0) -> sorter in (1), sorter out (2) -> tube (3), left to right
    const graph = buildGraph([
      port(1, [0, 0, 0], EAST),
      port(2, [1, 0, 0], WEST, { flow: "in" }),
      port(2, [1, 0, 0], EAST, { flow: "out" }),
      port(3, [2, 0, 0], WEST),
    ]);
    expect(reachable(graph, 0, 3)).toBe(true);
    expect(reachable(graph, 3, 0)).toBe(false);
  });
});
