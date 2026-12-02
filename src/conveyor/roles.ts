// Who supplies and who uses each kind of thing, and which marker shape a block
// gets. This is a table of the app's own judgement, looked up by block type.

import type { BlockInfo } from "../catalog";

/** The kinds of thing that get their own line color. */
export type Kind = "ammo" | "hydrogen" | "ice" | "oxygen" | "components" | "ore";
export const KINDS: Kind[] = ["ammo", "hydrogen", "ice", "oxygen", "components", "ore"];

export interface Role {
  /** Makes or stores it, so a line can start here. */
  supplies: boolean;
  /** Needs it. */
  uses: boolean;
}

export type Shape = "square" | "arrow" | "diamond" | "hexagon" | "cross" | "ring" | "dot";

interface Entry {
  supplies?: Kind[];
  uses?: Kind[];
  /** Left out: a block with a role gets a dot. */
  shape?: Shape;
}

/** Things drills collect, and things a player can load into storage by hand. */
const GATHERED: Entry = { supplies: ["ice", "ore"], shape: "hexagon" };
const STORED: Kind[] = ["ice", "ore", "components", "ammo"];
const WEAPON: Entry = { uses: ["ammo"], shape: "cross" };

/** Keyed by the block's type id. Tanks and thrusters also depend on their gas. */
const BY_TYPE: Record<string, Entry> = {
  OxygenGenerator: { supplies: ["hydrogen", "oxygen"], uses: ["ice"], shape: "diamond" },
  OxygenFarm: { supplies: ["oxygen"], shape: "diamond" },
  HydrogenEngine: { uses: ["hydrogen"] },
  Cockpit: { uses: ["hydrogen", "oxygen"] },
  MedicalRoom: { uses: ["hydrogen", "oxygen"] },
  SurvivalKit: { uses: ["hydrogen", "ore"] },
  AirVent: { uses: ["oxygen"] },
  CryoChamber: { uses: ["oxygen"] },
  Drill: GATHERED,
  Collector: GATHERED,
  CargoContainer: { supplies: STORED, shape: "square" },
  ShipConnector: { supplies: STORED, shape: "ring" },
  Assembler: { supplies: ["components", "ammo"], shape: "diamond" },
  Refinery: { uses: ["ore"], shape: "diamond" },
  ShipWelder: { uses: ["components"] },
  LargeGatlingTurret: WEAPON,
  LargeMissileTurret: WEAPON,
  InteriorTurret: WEAPON,
  SmallGatlingGun: WEAPON,
  SmallMissileLauncher: WEAPON,
  SmallMissileLauncherReload: WEAPON,
  // A sorter neither supplies nor uses anything, but its direction matters.
  ConveyorSorter: { shape: "arrow" },
};

function entryOf(info: BlockInfo): Entry | undefined {
  if (info.type_id === "OxygenTank") {
    // The game calls every gas tank an "OxygenTank"; the stored gas tells them apart.
    return { supplies: [info.gas === "Hydrogen" ? "hydrogen" : "oxygen"], shape: "square" };
  }
  if (info.type_id === "Thrust") {
    return info.gas === "Hydrogen" ? { uses: ["hydrogen"] } : undefined;
  }
  // `hasOwnProperty` so a type called "constructor" cannot find a built-in.
  return Object.prototype.hasOwnProperty.call(BY_TYPE, info.type_id) ? BY_TYPE[info.type_id] : undefined;
}

/** The kinds this block has something to do with; others are left out. */
export function rolesOf(info: BlockInfo): Partial<Record<Kind, Role>> {
  const entry = entryOf(info);
  const roles: Partial<Record<Kind, Role>> = {};
  for (const kind of KINDS) {
    const supplies = entry?.supplies?.includes(kind) ?? false;
    const uses = entry?.uses?.includes(kind) ?? false;
    if (supplies || uses) roles[kind] = { supplies, uses };
  }
  return roles;
}

/** The marker drawn where a line reaches this block, or null for none. */
export function shapeOf(info: BlockInfo): Shape | null {
  const entry = entryOf(info);
  return entry ? (entry.shape ?? "dot") : null;
}
