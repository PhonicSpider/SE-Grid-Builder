import { describe, expect, it } from "vitest";
import type { BlockInfo } from "../catalog";
import { KINDS, rolesOf, shapeOf, type Kind } from "./roles";

function info(typeId: string, gas: string | null = null): BlockInfo {
  return { type_id: typeId, gas } as BlockInfo;
}

/** The kinds a block supplies and uses, as two sorted lists. */
function summary(typeId: string, gas: string | null = null): { supplies: Kind[]; uses: Kind[] } {
  const roles = rolesOf(info(typeId, gas));
  return {
    supplies: KINDS.filter((kind) => roles[kind]?.supplies).sort(),
    uses: KINDS.filter((kind) => roles[kind]?.uses).sort(),
  };
}

const TURRETS_AND_GUNS = [
  "LargeGatlingTurret",
  "LargeMissileTurret",
  "InteriorTurret",
  "SmallGatlingGun",
  "SmallMissileLauncher",
  "SmallMissileLauncherReload",
];

describe("rolesOf", () => {
  const table: Array<[string, string | null, Kind[], Kind[]]> = [
    ["OxygenGenerator", null, ["hydrogen", "oxygen"], ["ice"]],
    ["OxygenTank", "Hydrogen", ["hydrogen"], []],
    ["OxygenTank", "Oxygen", ["oxygen"], []],
    ["OxygenTank", null, ["oxygen"], []],
    ["OxygenFarm", null, ["oxygen"], []],
    ["Thrust", "Hydrogen", [], ["hydrogen"]],
    ["Thrust", null, [], []],
    ["HydrogenEngine", "Hydrogen", [], ["hydrogen"]],
    ["Cockpit", null, [], ["hydrogen", "oxygen"]],
    ["MedicalRoom", null, [], ["hydrogen", "oxygen"]],
    ["SurvivalKit", null, [], ["hydrogen", "ore"]],
    ["AirVent", null, [], ["oxygen"]],
    ["CryoChamber", null, [], ["oxygen"]],
    ["Drill", null, ["ice", "ore"], []],
    ["Collector", null, ["ice", "ore"], []],
    ["CargoContainer", null, ["ammo", "components", "ice", "ore"], []],
    ["ShipConnector", null, ["ammo", "components", "ice", "ore"], []],
    ["Assembler", null, ["ammo", "components"], []],
    ["Refinery", null, [], ["ore"]],
    ["ShipWelder", null, [], ["components"]],
    ...TURRETS_AND_GUNS.map((type): [string, null, Kind[], Kind[]] => [type, null, [], ["ammo"]]),
    ["Conveyor", null, [], []],
    ["ConveyorConnector", null, [], []],
    ["ConveyorSorter", null, [], []],
    ["CubeBlock", null, [], []],
  ];

  it.each(table)("%s (gas %s)", (typeId, gas, supplies, uses) => {
    expect(summary(typeId, gas)).toEqual({ supplies, uses });
  });
});

describe("shapeOf", () => {
  const table: Array<[string, string | null]> = [
    ["CargoContainer", "square"],
    ["OxygenTank", "square"],
    ["ConveyorSorter", "arrow"],
    ["OxygenGenerator", "diamond"],
    ["OxygenFarm", "diamond"],
    ["Assembler", "diamond"],
    ["Refinery", "diamond"],
    ["Drill", "hexagon"],
    ["Collector", "hexagon"],
    ...TURRETS_AND_GUNS.map((type): [string, string] => [type, "cross"]),
    ["ShipConnector", "ring"],
    ["AirVent", "dot"],
    ["ShipWelder", "dot"],
    ["Conveyor", null],
    ["ConveyorConnector", null],
    ["CubeBlock", null],
  ];

  it.each(table)("%s is %s", (typeId, shape) => {
    expect(shapeOf(info(typeId))).toBe(shape);
  });
});
