// Where lines and markers go, and what color they are. Only arithmetic here, so
// it can be tested without a screen; overlay.ts does the drawing.

import type { Vector } from "../orientation";
import { KINDS, type Kind } from "./roles";
import type { Routes, Segment } from "./routes";

export const KIND_COLORS: Record<Kind, string> = {
  ammo: "#ff5a4d",
  hydrogen: "#ff9d1e",
  ice: "#7fd8ff",
  oxygen: "#4f8cff",
  components: "#3ddc84",
  ore: "#c58bff",
};

/** How far apart side-by-side lines run, in grid cells. */
const LANE_SPACING = 0.08;

/** The furthest apart two of one block's markers are put along their lines, in cells. */
const MARKER_STEP = 0.2;
/** How much of a line's length markers may spread over. */
const MARKER_REACH = 0.85;
/** How far apart warning markers with no line are stacked, in cells. */
const RING_STEP = 0.3;

/**
 * How far to move one kind's lines (in grid cells, on all three axes) so that
 * kinds sharing a tube run side by side instead of on top of each other.
 */
export function laneOffset(kind: Kind, shown: Kind[]): number {
  // Always in the same order, however the switches were clicked.
  const lanes = KINDS.filter((each) => shown.includes(each));
  return (lanes.indexOf(kind) - (lanes.length - 1) / 2) * LANE_SPACING;
}

/** One marker to draw on one block. */
export interface Marker {
  blockId: number;
  kind: Kind;
  /** Needs this and has no supply: gets the warning ring. */
  starved: boolean;
  /** Where it goes, in grid cells. */
  position: Vector;
  /** The block has other markers too, so this one is drawn smaller. */
  crowded: boolean;
}

/** For each point that lines start at: the direction and length of the longest one. */
function longestFromEach(segments: Segment[]): Map<string, Vector> {
  const longest = new Map<string, Vector>();
  for (const { from, to } of segments) {
    const along = to.map((value, axis) => value - from[axis]) as Vector;
    const best = longest.get(from.join(","));
    if (!best || Math.hypot(...along) > Math.hypot(...best)) longest.set(from.join(","), along);
  }
  return longest;
}

/**
 * One marker per block per kind. Each sits ON its own kind's line, in that
 * line's lane, so it stays there however the camera is turned. A block's
 * markers are stepped outward from its middle so they do not cover each other.
 * `centers` holds the middle of each block, by id.
 */
export function markersFor(routes: Map<Kind, Routes>, centers: Map<number, Vector>): Marker[] {
  const shown = [...routes.keys()];
  /** Per block: each kind marked there, with the line piece its marker can sit on. */
  const perBlock = new Map<number, Array<{ kind: Kind; starved: boolean; along: Vector | null }>>();

  for (const kind of KINDS) {
    const found = routes.get(kind);
    if (!found) continue;

    // Every piece of line starts at a block's middle. Keep the longest from
    // each, as the direction and length from the middle to its end. A block
    // that is only on a backup line uses that instead.
    const longest = longestFromEach(found.backups ?? []);
    for (const [start, along] of longestFromEach(found.segments)) longest.set(start, along);

    const starved = new Set(found.starved);
    for (const blockId of new Set([...found.marked, ...found.starved])) {
      const center = centers.get(blockId);
      if (!center) continue;
      const own = perBlock.get(blockId) ?? [];
      own.push({ kind, starved: starved.has(blockId), along: longest.get(center.join(",")) ?? null });
      perBlock.set(blockId, own);
    }
  }

  const markers: Marker[] = [];
  for (const [blockId, own] of perBlock) {
    const center = centers.get(blockId)!;
    const lined = own.filter((each) => each.along !== null);
    // One step size for the whole block, small enough for its shortest line.
    const shortest = Math.min(...lined.map((each) => Math.hypot(...each.along!)));
    const step = lined.length > 1 ? Math.min(MARKER_STEP, (shortest * MARKER_REACH) / (lined.length - 1)) : 0;

    let onLines = 0;
    // With no line to sit on, warning markers are stacked upward instead.
    let stacked = lined.length > 0 ? 1 : 0;
    for (const { kind, starved, along } of own) {
      const position = center.map((value) => value + laneOffset(kind, shown)) as Vector;
      if (along) {
        // Lanes shift each kind a little further in the positive direction. On a
        // line running the other way, count the steps from the far end, so that
        // the step and the lane add up instead of cancelling out.
        const backwards = along[0] + along[1] + along[2] < 0;
        const slot = backwards ? lined.length - 1 - onLines : onLines;
        onLines++;
        const share = (slot * step) / Math.hypot(...along);
        along.forEach((part, axis) => (position[axis] += part * share));
      } else {
        position[1] += stacked++ * RING_STEP;
      }
      markers.push({ blockId, kind, starved, position, crowded: own.length > 1 });
    }
  }
  return markers;
}

/**
 * How far to turn a picture that points up so that it points from one screen
 * position to another. Positions run from -1 to 1 across the view, so `aspect`
 * (width divided by height) evens out the two directions. Null when the two
 * positions coincide, which is when the direction points straight at the viewer.
 */
export function screenAngle(
  from: { x: number; y: number },
  to: { x: number; y: number },
  aspect: number,
): number | null {
  const sideways = (to.x - from.x) * aspect;
  const upward = to.y - from.y;
  if (Math.hypot(sideways, upward) < 1e-6) return null;
  return Math.atan2(upward, sideways) - Math.PI / 2;
}
