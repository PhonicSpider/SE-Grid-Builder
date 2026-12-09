import { describe, expect, it } from "vitest";
import { loopPorts } from "./backups";
import type { PortGraph } from "./graph";
import type { WorldPort } from "./ports";

/** A repeatable stream of "random" numbers, so a failure can be run again. */
function randomNumbers(seed: number) {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

/** Blocks 1..count joined at random. Optionally, some two-link blocks become sorters. */
function randomGraph(seed: number, sorters: boolean): PortGraph {
  const random = randomNumbers(seed);
  const count = 4 + Math.floor(random() * 4);
  const pairs: Array<[number, number]> = [];
  for (let link = 0; link < count + Math.floor(random() * 4); link++) {
    const first = 1 + Math.floor(random() * count);
    const second = 1 + Math.floor(random() * count);
    if (first !== second) pairs.push([first, second]);
  }

  const ports: WorldPort[] = [];
  const addPort = (blockId: number) =>
    ports.push({ blockId, cell: [0, 0, 0], face: [1, 0, 0], small: false, flow: "both" }) - 1;
  const joins = pairs.map(([first, second]) => [addPort(first), addPort(second)]);

  if (sorters) {
    for (let block = 1; block <= count; block++) {
      const own = ports.filter((port) => port.blockId === block);
      // Blocks 1 to 3 are where routes start and end, which a sorter never is.
      if (block > 3 && own.length === 2 && random() < 0.7) [own[0].flow, own[1].flow] = ["in", "out"];
    }
  }

  const edges: PortGraph["edges"] = ports.map(() => []);
  const connect = (from: number, to: number) => {
    if (ports[from].flow !== "in" && ports[to].flow !== "out") edges[from].push({ to, small: false });
  };
  for (const [first, second] of joins) {
    connect(first, second);
    connect(second, first);
  }
  ports.forEach((port, index) => {
    if (port.flow === "out") return;
    ports.forEach((other, to) => {
      if (to !== index && other.blockId === port.blockId && other.flow !== "in") {
        edges[index].push({ to, small: false });
      }
    });
  });
  return { ports, edges };
}

/** The slow, obvious answer: walk every route there is and note the connections used. */
function everyRoute(graph: PortGraph, from: Set<number>, to: Set<number>): Set<number> {
  const used = new Set<number>();
  const walk = (port: number, visited: Set<number>, trail: number[]) => {
    for (const edge of graph.edges[port]) {
      const block = graph.ports[edge.to].blockId;
      if (block === graph.ports[port].blockId || visited.has(block)) continue;
      const route = [...trail, port, edge.to];
      if (to.has(block)) route.forEach((each) => used.add(each));
      for (const next of [edge.to, ...graph.edges[edge.to].map((inside) => inside.to)]) {
        if (graph.ports[next].blockId === block) walk(next, new Set([...visited, block]), route);
      }
    }
  };
  graph.ports.forEach((port, index) => {
    if (from.has(port.blockId) && port.flow !== "in") walk(index, new Set([port.blockId]), []);
  });
  return used;
}

const sorted = (ports: Iterable<number>) => [...new Set(ports)].sort((a, b) => a - b);

describe("loopPorts", () => {
  const from = new Set([1, 2]);
  const to = new Set([1, 2, 3]);

  it("matches walking every route, on 500 random networks without sorters", () => {
    for (let seed = 1; seed <= 500; seed++) {
      const graph = randomGraph(seed, false);

      expect(sorted(loopPorts(graph, from, to)), `seed ${seed}`).toEqual(sorted(everyRoute(graph, from, to)));
    }
  });

  it("matches walking every route, on random networks with one-way sorters", () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const graph = randomGraph(seed, true);

      expect(sorted(loopPorts(graph, from, to)), `seed ${seed}`).toEqual(sorted(everyRoute(graph, from, to)));
    }
  });

  it("handles a very long ship without running out of stack", () => {
    const length = 50_000;
    const ports: WorldPort[] = [];
    const edges: PortGraph["edges"] = [];
    for (let block = 1; block < length; block++) {
      const first = ports.length;
      for (const blockId of [block, block + 1]) {
        ports.push({ blockId, cell: [0, 0, 0], face: [1, 0, 0], small: false, flow: "both" });
      }
      edges.push([{ to: first + 1, small: false }], [{ to: first, small: false }]);
    }

    expect(loopPorts({ ports, edges }, new Set([1]), new Set([length]))).toHaveLength(ports.length);
  });
});
