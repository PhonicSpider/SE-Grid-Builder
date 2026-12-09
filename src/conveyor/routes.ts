// Decides which lines to draw for one kind of thing (hydrogen, ammo, ...):
// short paths through the port graph that join everything supplying it to
// everything using it. Tube that leads nowhere useful gets no line.

import { footprint, type Vector } from "../orientation";
import type { PlacedBlock } from "../ship";
import { loopPorts } from "./backups";
import { buildGraph, type Edge, type PortGraph } from "./graph";
import { portPoint } from "./ports";
import { KINDS, rolesOf, shapeOf, type Kind, type Role } from "./roles";

/** One straight piece of line, in grid cells. */
export interface Segment {
  from: Vector;
  to: Vector;
  /** Only small items get this far (the line is drawn dashed). */
  limited: boolean;
}

export interface Routes {
  segments: Segment[];
  /** Other ways round, drawn faded. Only there when asked for and found. */
  backups?: Segment[];
  /** Blocks on a line that get a marker (block ids). */
  marked: number[];
  /** Blocks that need this and have no supply connected (block ids). */
  starved: number[];
}

export interface RouteOptions {
  /** For mods that let every item through small conveyors. */
  smallCarriesAll: boolean;
  /** Also find the other ways round (see backups.ts). */
  backups?: boolean;
}

/** How the search first got to a port. */
interface Step {
  /** The port it came from, or null for a starting port. */
  previous: number | null;
  distance: number;
  /** Whether the path here went through a small port (when size matters). */
  limited: boolean;
  /** The starting port this path grew from. */
  origin: number;
}

/** What a search found: a step for each port it reached. */
interface Reached {
  /** Indexed by port number (much quicker than a Map); gaps were not reached. */
  steps: Array<Step | undefined>;
  /** The port numbers reached, in the order they were found. */
  order: number[];
}

/**
 * Spreads out from all the starting ports at once, nearest first. When size
 * matters, everything reachable through large ports only is reached first, so a
 * long large path beats a short small one.
 */
function search(edges: Edge[][], starts: number[], sizeMatters: boolean): Reached {
  const steps: Array<Step | undefined> = new Array(edges.length);
  const order: number[] = [];
  for (const port of starts) {
    steps[port] = { previous: null, distance: 0, limited: false, origin: port };
    order.push(port);
  }

  /** One pass. `buckets[d]` holds the ports at distance `d` still to expand. */
  const spread = (useSmall: boolean) => {
    const buckets: number[][] = [];
    const add = (port: number, distance: number) => (buckets[distance] ??= []).push(port);
    for (const port of order) add(port, steps[port]!.distance);

    for (let distance = 0; distance < buckets.length; distance++) {
      for (const port of buckets[distance] ?? []) {
        const here = steps[port]!;
        for (const edge of edges[port]) {
          if (steps[edge.to] || (edge.small && !useSmall)) continue;
          steps[edge.to] = {
            previous: port,
            distance: distance + 1,
            limited: here.limited || (sizeMatters && edge.small),
            origin: here.origin,
          };
          order.push(edge.to);
          add(edge.to, distance + 1);
        }
      }
    }
  };

  if (sizeMatters) spread(false);
  spread(true);
  return { steps, order };
}

/** Things worked out from a graph once and shared by all the kinds. */
interface Prepared {
  portsOf: Map<number, number[]>;
  /** The connections that work in both directions. */
  twoWay: Edge[][];
}

const preparedGraphs = new WeakMap<PortGraph, Prepared>();

function prepare(graph: PortGraph): Prepared {
  let prepared = preparedGraphs.get(graph);
  if (!prepared) {
    const portsOf = new Map<number, number[]>();
    graph.ports.forEach((port, index) => {
      const own = portsOf.get(port.blockId);
      if (own) own.push(index);
      else portsOf.set(port.blockId, [index]);
    });
    const twoWay = graph.edges.map((list, from) =>
      list.filter((edge) => graph.edges[edge.to].some((back) => back.to === from)),
    );
    prepared = { portsOf, twoWay };
    preparedGraphs.set(graph, prepared);
  }
  return prepared;
}

/** Keeps track of which blocks are already joined by lines ("union-find"). */
class Groups {
  private parent = new Map<number, number>();

  find(block: number): number {
    let root = block;
    while (this.parent.has(root)) root = this.parent.get(root)!;
    // Point everything on the way straight at the root, so later look-ups are quick.
    while (block !== root) {
      const next = this.parent.get(block)!;
      this.parent.set(block, root);
      block = next;
    }
    return root;
  }

  join(first: number, second: number): void {
    const [a, b] = [this.find(first), this.find(second)];
    if (a !== b) this.parent.set(a, b);
  }
}

/** The same connections, each pointing the other way. */
function reverse(edges: Edge[][]): Edge[][] {
  const reversed: Edge[][] = edges.map(() => []);
  edges.forEach((list, from) => list.forEach((edge) => reversed[edge.to].push({ to: from, small: edge.small })));
  return reversed;
}

/** Of a block's ports, the one a search reached best: large paths first, then the shortest. */
function bestPort(reached: Reached, ports: number[]): number | null {
  let best: number | null = null;
  for (const port of ports) {
    const step = reached.steps[port];
    if (!step) continue;
    const bestStep = best === null ? null : reached.steps[best]!;
    if (
      !bestStep ||
      Number(step.limited) < Number(bestStep.limited) ||
      (step.limited === bestStep.limited && step.distance < bestStep.distance)
    ) {
      best = port;
    }
  }
  return best;
}

/** Does the small-conveyor size limit apply to this kind? */
function sizeMattersFor(kind: Kind, options: RouteOptions): boolean {
  return !options.smallCarriesAll && (kind === "ammo" || kind === "components");
}

/** The blocks that supply or use a kind. Blocks without ports (no model) take no part. */
function participants(kind: Kind, blocks: PlacedBlock[], portsOf: Map<number, number[]>) {
  const supplies: number[] = [];
  const users: number[] = [];
  for (const block of blocks) {
    const role = rolesOf(block.info)[kind];
    if (!role || !portsOf.has(block.id)) continue;
    if (role.supplies) supplies.push(block.id);
    else users.push(block.id);
  }
  return { supplies, users };
}

/** The ports that are on a line so far. */
class Drawing {
  /** Port number to "only small items get this far". */
  private drawn = new Map<number, boolean>();
  /** The same for ports that are only on another way round. */
  private spare = new Map<number, boolean>();
  readonly blocks = new Set<number>();

  constructor(private graph: PortGraph) {}

  /** Adds one port. If any path reaches it fully, it stays solid. */
  add(port: number, limited: boolean): void {
    this.drawn.set(port, (this.drawn.get(port) ?? true) && limited);
    this.blocks.add(this.graph.ports[port].blockId);
  }

  /** Adds a port on another way round. A port already on a line stays as it is. */
  addBackup(port: number, limited: boolean): void {
    if (this.drawn.has(port)) return;
    this.spare.set(port, limited);
    this.blocks.add(this.graph.ports[port].blockId);
  }

  /**
   * Turns the ports into line segments. Each runs from the middle of its block
   * to its face; neighboring blocks' ports meet on the face they share.
   */
  routes(blockById: Map<number, PlacedBlock>, starved: number[]): Routes {
    const segment = ([port, limited]: [number, boolean]): Segment => {
      const block = blockById.get(this.graph.ports[port].blockId)!;
      const size = footprint(block.info.size, block.orientation);
      const center = block.position.map((value, axis) => value + size[axis] / 2) as Vector;
      return { from: center, to: portPoint(this.graph.ports[port]), limited };
    };
    const segments = [...this.drawn].map(segment);
    const marked = [...this.blocks].filter((id) => shapeOf(blockById.get(id)!.info) !== null);
    const routes: Routes = { segments, marked, starved };
    if (this.spare.size > 0) routes.backups = [...this.spare].map(segment);
    return routes;
  }
}

/**
 * Adds the other ways round between two groups of blocks. `fromSupplies` is a
 * search from the supplies: it says what they can reach, and how.
 */
function addBackups(drawing: Drawing, graph: PortGraph, fromSupplies: Reached, from: number[], to: number[]): void {
  for (const port of loopPorts(graph, new Set(from), new Set(to))) {
    const step = fromSupplies.steps[port];
    if (step) drawing.addBackup(port, step.limited);
  }
}

export function findRoutes(kind: Kind, graph: PortGraph, blocks: PlacedBlock[], options: RouteOptions): Routes {
  const { ports, edges } = graph;
  const sizeMatters = sizeMattersFor(kind, options);

  const blockById = new Map(blocks.map((block) => [block.id, block]));
  const { portsOf, twoWay } = prepare(graph);

  const { supplies, users } = participants(kind, blocks, portsOf);
  const isSupply = new Set(supplies);
  const isUser = new Set(users);

  const drawing = new Drawing(graph);
  const drawnBlocks = drawing.blocks;
  const joined = new Groups();

  /** Adds the path that led the search to `end`. */
  const drawPath = (reached: Reached, end: number) => {
    for (let port: number | null = end; port !== null; port = reached.steps[port]!.previous) {
      drawing.add(port, reached.steps[port]!.limited);
      joined.join(ports[port].blockId, ports[end].blockId);
    }
  };

  // 1. From every supply at once, to each user.
  const fromSupplies = search(
    edges,
    supplies.flatMap((id) => portsOf.get(id)!.filter((port) => ports[port].flow !== "in")),
    sizeMatters,
  );
  const starved: number[] = [];
  for (const user of users) {
    const best = bestPort(fromSupplies, portsOf.get(user)!);
    if (best === null) starved.push(user);
    else drawPath(fromSupplies, best);
  }

  // 2. Join the separate groups of lines that share a network. Only two-way
  //    connections count here, so no link is shown that nothing could use.
  const seeds = [...new Set([...supplies, ...drawnBlocks])].flatMap((id) => portsOf.get(id)!);
  const spread = search(twoWay, seeds, sizeMatters);
  const groupOf = (port: number) => joined.find(ports[spread.steps[port]!.origin].blockId);

  // Every place where the spread of one group meets the spread of another.
  const bridges: Array<{ from: number; to: number; limited: boolean; length: number }> = [];
  for (const from of spread.order) {
    const here = spread.steps[from]!;
    for (const edge of twoWay[from]) {
      const there = spread.steps[edge.to];
      if (!there || groupOf(from) === groupOf(edge.to)) continue;
      bridges.push({
        from,
        to: edge.to,
        limited: here.limited || there.limited || (sizeMatters && edge.small),
        length: here.distance + there.distance,
      });
    }
  }
  bridges.sort((a, b) => Number(a.limited) - Number(b.limited) || a.length - b.length);
  for (const bridge of bridges) {
    if (groupOf(bridge.from) === groupOf(bridge.to)) continue; // joined meanwhile
    drawPath(spread, bridge.from);
    drawPath(spread, bridge.to);
    if (bridge.limited) {
      drawing.add(bridge.from, true);
      drawing.add(bridge.to, true);
    }
    joined.join(ports[bridge.from].blockId, ports[bridge.to].blockId);
  }

  // 3. A supply still without a line may be joined to another through a
  //    one-way sorter: toward a supply or user it reaches, else from a supply.
  let reversed: Edge[][] | null = null;
  for (const supply of supplies) {
    if (drawnBlocks.has(supply)) continue;
    const nearest = (reached: Reached, wanted: (block: number) => boolean): number | null => {
      let best: number | null = null;
      for (const port of reached.order) {
        const block = ports[port].blockId;
        if (block === supply || !wanted(block)) continue;
        if (best === null || reached.steps[port]!.distance < reached.steps[best]!.distance) best = port;
      }
      return best;
    };
    const own = portsOf.get(supply)!;

    let reached = search(edges, own.filter((port) => ports[port].flow !== "in"), sizeMatters);
    let target = nearest(reached, (block) => isSupply.has(block) || (isUser.has(block) && drawnBlocks.has(block)));
    if (target === null) {
      reversed ??= reverse(edges);
      reached = search(reversed, own.filter((port) => ports[port].flow !== "out"), sizeMatters);
      target = nearest(reached, (block) => isSupply.has(block));
    }
    if (target !== null) drawPath(reached, target);
  }

  // 4. Last, so that anything already on a line is not also a backup.
  if (options.backups) addBackups(drawing, graph, fromSupplies, supplies, [...supplies, ...users]);

  return drawing.routes(blockById, starved);
}

// ---------------------------------------------------------------------------
// The Inspect tool: only the lines that reach one block
// ---------------------------------------------------------------------------

/** What to show when a block is clicked with the Inspect tool, by kind. */
export function routesThrough(
  blockId: number,
  graph: PortGraph,
  blocks: PlacedBlock[],
  options: RouteOptions,
): Map<Kind, Routes> {
  const found = new Map<Kind, Routes>();
  const block = blocks.find((each) => each.id === blockId);
  if (!block) return found;

  const roles = rolesOf(block.info);
  // A tube or sorter has no role of its own: show everything on its network.
  const network = Object.keys(roles).length === 0 ? networkOf(blockId, graph, blocks) : null;

  for (const kind of KINDS) {
    const role = roles[kind];
    let routes: Routes;
    if (network) routes = findRoutes(kind, network.graph, network.blocks, options);
    else if (role) routes = ownRoutes(kind, block, role, graph, blocks, options);
    else continue;
    if (routes.segments.length > 0 || routes.starved.length > 0) found.set(kind, routes);
  }
  return found;
}

/** Just the part of the ship joined to this block, whichever way things can move. */
function networkOf(blockId: number, graph: PortGraph, blocks: PlacedBlock[]) {
  const { portsOf } = prepare(graph);
  const backwards = reverse(graph.edges);
  const seen = new Set(portsOf.get(blockId) ?? []);
  const waiting = [...seen];
  while (waiting.length > 0) {
    const port = waiting.pop()!;
    for (const edge of [...graph.edges[port], ...backwards[port]]) {
      if (seen.has(edge.to)) continue;
      seen.add(edge.to);
      waiting.push(edge.to);
    }
  }
  const ids = new Set([...seen].map((port) => graph.ports[port].blockId));
  return {
    graph: buildGraph(graph.ports.filter((port) => ids.has(port.blockId))),
    blocks: blocks.filter((each) => ids.has(each.id)),
  };
}

/**
 * For a block that supplies a kind: paths to everything it can reach. For a
 * block that uses it: paths from every supply that can reach it.
 */
function ownRoutes(
  kind: Kind,
  block: PlacedBlock,
  role: Role,
  graph: PortGraph,
  blocks: PlacedBlock[],
  options: RouteOptions,
): Routes {
  const { ports, edges } = graph;
  const { portsOf } = prepare(graph);
  const blockById = new Map(blocks.map((each) => [each.id, each]));
  const sizeMatters = sizeMattersFor(kind, options);
  const { supplies, users } = participants(kind, blocks, portsOf);
  const drawing = new Drawing(graph);
  const own = portsOf.get(block.id) ?? [];

  /** The search's path from `end` back to where it started, `end` first. */
  const pathTo = (reached: Reached, end: number) => {
    const path: number[] = [];
    for (let port: number | null = end; port !== null; port = reached.steps[port]!.previous) path.push(port);
    return path;
  };

  if (role.supplies) {
    const reached = search(edges, own.filter((port) => ports[port].flow !== "in"), sizeMatters);
    for (const other of [...supplies, ...users]) {
      if (other === block.id) continue;
      const best = bestPort(reached, portsOf.get(other)!);
      if (best === null) continue;
      for (const port of pathTo(reached, best)) drawing.add(port, reached.steps[port]!.limited);
    }
    if (options.backups) {
      const others = [...supplies, ...users].filter((other) => other !== block.id);
      addBackups(drawing, graph, reached, [block.id], others);
    }
    return drawing.routes(blockById, []);
  }

  // Search backwards from the user, so one search serves every supply.
  const reached = search(reverse(edges), own.filter((port) => ports[port].flow !== "out"), sizeMatters);
  let fed = false;
  for (const supply of supplies) {
    const best = bestPort(reached, portsOf.get(supply)!.filter((port) => ports[port].flow !== "in"));
    if (best === null) continue;
    fed = true;
    // This path already runs from the supply to the user. "Only small items get
    // here" has to be counted that way round, starting at the supply.
    let limited = false;
    let before: number | null = null;
    for (const port of pathTo(reached, best)) {
      if (sizeMatters && before !== null && edges[before].some((edge) => edge.to === port && edge.small)) {
        limited = true;
      }
      drawing.add(port, limited);
      before = port;
    }
  }
  if (options.backups) {
    const starts = supplies.flatMap((id) => portsOf.get(id)!.filter((port) => ports[port].flow !== "in"));
    addBackups(drawing, graph, search(edges, starts, sizeMatters), supplies, [block.id]);
  }
  return drawing.routes(blockById, !fed && own.length > 0 ? [block.id] : []);
}
