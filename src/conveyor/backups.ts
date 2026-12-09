// Finds the "other ways round": every connection that lies on some route from one
// group of blocks to another without visiting a block twice. A dead end, or a
// loop hanging off a line by a single block, is not on any such route.
//
// The trick: add two imaginary blocks, "start" (joined to every block a route may
// begin at) and "finish" (joined to every block it may end at), and join those two
// to each other. A connection is on a route exactly when it shares a loop with
// that start-to-finish link. Graph theory calls such a set of connections a
// "biconnected component".

import type { PortGraph } from "./graph";

/** The imaginary blocks. Real block ids are never negative. */
const START = -1;
const FINISH = -2;

/** One way out of a block: where it leads, and which link it is. */
interface Way {
  to: number;
  link: number;
}

/**
 * The ports (indexes into `graph.ports`) of every connection between blocks that
 * lies on a route from a block in `from` to a different block in `to`.
 */
export function loopPorts(graph: PortGraph, from: Set<number>, to: Set<number>): number[] {
  const { ports, edges } = graph;

  const portsOf = new Map<number, number[]>();
  ports.forEach((port, index) => {
    const own = portsOf.get(port.blockId);
    if (own) own.push(index);
    else portsOf.set(port.blockId, [index]);
  });

  // Sorters that cannot be passed in their own direction take no part at all,
  // which also turns the tube leading to them into a dead end.
  const closed = new Set<number>();
  for (const [blockId, own] of portsOf) {
    const entrances = own.filter((port) => ports[port].flow === "in");
    const exits = own.filter((port) => ports[port].flow === "out");
    if (entrances.length === 0 || exits.length === 0) continue;
    if (!passable(graph, portsOf, from, to, entrances, exits)) closed.add(blockId);
  }

  // Block-to-block connections, each listed once. `links[i]` holds its two ports.
  const links: Array<[number, number]> = [];
  const ways = new Map<number, Way[]>();
  const join = (first: number, second: number, link: number) => {
    for (const [here, there] of [
      [first, second],
      [second, first],
    ]) {
      const list = ways.get(here);
      if (list) list.push({ to: there, link });
      else ways.set(here, [{ to: there, link }]);
    }
  };

  // The start-to-finish link goes first, so the walk below begins with it. The
  // imaginary links get negative numbers, to tell them from real ones.
  let imaginary = -1;
  join(START, FINISH, imaginary--);
  for (const block of from) if (portsOf.has(block)) join(START, block, imaginary--);
  for (const block of to) if (portsOf.has(block)) join(FINISH, block, imaginary--);

  const listed = new Set<string>();
  edges.forEach((list, port) => {
    for (const edge of list) {
      const [first, second] = [ports[port].blockId, ports[edge.to].blockId];
      if (first === second || closed.has(first) || closed.has(second)) continue;
      const key = port < edge.to ? `${port},${edge.to}` : `${edge.to},${port}`;
      if (listed.has(key)) continue;
      listed.add(key);
      join(first, second, links.length);
      links.push([port, edge.to]);
    }
  });

  return componentOfFirstLink(ways).flatMap((link) => (link >= 0 ? links[link] : []));
}

/**
 * The links sharing a loop with the first link out of START (Tarjan's method).
 * Written with its own stack rather than a function that calls itself, which
 * would run out of room on a long ship.
 */
function componentOfFirstLink(ways: Map<number, Way[]>): number[] {
  // The order blocks were first visited in, and the earliest visit reachable from each.
  const visited = new Map<number, number>([[START, 0]]);
  const earliest = new Map<number, number>([[START, 0]]);
  const found: number[] = [];

  const first = ways.get(START)![0];
  visited.set(first.to, 1);
  earliest.set(first.to, 1);
  found.push(first.link);
  const walk = [{ block: first.to, arrivedBy: first.link, next: 0 }];

  while (walk.length > 0) {
    const here = walk[walk.length - 1];
    const way = ways.get(here.block)![here.next++];

    if (way) {
      if (way.link === here.arrivedBy) continue;
      const seen = visited.get(way.to);
      if (seen === undefined) {
        const order = visited.size;
        visited.set(way.to, order);
        earliest.set(way.to, order);
        found.push(way.link);
        walk.push({ block: way.to, arrivedBy: way.link, next: 0 });
      } else if (seen < visited.get(here.block)!) {
        // A way back to somewhere earlier: this closes a loop.
        found.push(way.link);
        earliest.set(here.block, Math.min(earliest.get(here.block)!, seen));
      }
      continue;
    }

    // Finished with this block; report back to the one we came from.
    walk.pop();
    const parent = walk[walk.length - 1];
    if (!parent) break; // what is left in `found` is the first link's loops
    const back = earliest.get(here.block)!;
    earliest.set(parent.block, Math.min(earliest.get(parent.block)!, back));
    if (back >= visited.get(parent.block)!) {
      // Nothing down there loops back past the parent: it is a branch of its own.
      found.length = found.lastIndexOf(here.arrivedBy);
    }
  }
  return found;
}

/**
 * Can something go from a `from` block into this sorter and out of it to a `to`
 * block, without passing any block twice? The shortest way in is tried with
 * whatever way out is left, then the other order. In very tangled ships this can
 * answer "no" although a way exists; it never invents one.
 */
function passable(
  graph: PortGraph,
  portsOf: Map<number, number[]>,
  from: Set<number>,
  to: Set<number>,
  entrances: number[],
  exits: number[],
): boolean {
  const { ports } = graph;
  const sorter = ports[entrances[0]].blockId;
  const wayIn = (banned: Set<number>) =>
    pathBlocks(
      graph,
      [...from].filter((block) => !banned.has(block)).flatMap((block) => portsOf.get(block) ?? []),
      (port) => entrances.includes(port),
      banned,
    );
  const wayOut = (banned: Set<number>) =>
    pathBlocks(graph, exits, (port) => ports[port].blockId !== sorter && to.has(ports[port].blockId), banned);

  const inFirst = wayIn(new Set());
  if (inFirst) {
    inFirst.delete(sorter);
    if (wayOut(inFirst)) return true;
  }
  const outFirst = wayOut(new Set());
  if (outFirst) {
    outFirst.delete(sorter);
    if (wayIn(outFirst)) return true;
  }
  return false;
}

/** The blocks along a shortest one-way path from any start port to a goal port, or null. */
function pathBlocks(
  graph: PortGraph,
  starts: number[],
  isGoal: (port: number) => boolean,
  banned: Set<number>,
): Set<number> | null {
  const { ports, edges } = graph;
  const previous = new Map<number, number | null>();
  const waiting: number[] = [];
  for (const port of starts) {
    if (ports[port].flow === "in") continue; // nothing leaves through an entrance
    previous.set(port, null);
    waiting.push(port);
  }

  // `waiting` grows while it is walked, which visits the nearest ports first.
  for (const port of waiting) {
    for (const edge of edges[port]) {
      if (previous.has(edge.to) || banned.has(ports[edge.to].blockId)) continue;
      previous.set(edge.to, port);
      if (isGoal(edge.to)) {
        const blocks = new Set<number>();
        for (let step: number | null = edge.to; step !== null; step = previous.get(step)!) {
          blocks.add(ports[step].blockId);
        }
        return blocks;
      }
      waiting.push(edge.to);
    }
  }
  return null;
}
