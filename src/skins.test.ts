import { describe, expect, it } from "vitest";
import type { SkinInfo } from "./catalog";
import type { MaterialSlot } from "./modelLoader";
import { skinnedPaintMask, skinnedTexture } from "./skins";

const battered: SkinInfo = {
  subtype_id: "Battered_Armor",
  display_name: "Battered",
  icon: null,
  dlc: [],
  textures: [
    { material: "SquarePlate", path: "Textures\\battered_plate_cm.dds" },
    { material: "EdgeStraight", path: "Textures\\battered_edges_cm.dds" },
  ],
  paint_masks: [{ material: "SquarePlate", path: "Textures\\battered_plate_add.dds" }],
};

const slot = (material: string, texture = "Textures\\plain_cm.dds", glass = false): MaterialSlot => ({
  material,
  texture,
  paintMask: "Textures\\plain_add.dds",
  glass,
});

describe("skinnedTexture", () => {
  it("swaps in the skin's picture for a material the skin covers", () => {
    expect(skinnedTexture(slot("SquarePlate"), battered)).toBe("Textures\\battered_plate_cm.dds");
    expect(skinnedTexture(slot("EdgeStraight"), battered)).toBe("Textures\\battered_edges_cm.dds");
  });

  it("keeps the block's own picture for a material the skin does not cover", () => {
    expect(skinnedTexture(slot("Chrome"), battered)).toBe("Textures\\plain_cm.dds");
  });

  it("keeps the block's own picture when there is no skin, or the skin is not in the list", () => {
    expect(skinnedTexture(slot("SquarePlate"), undefined)).toBe("Textures\\plain_cm.dds");
  });

  it("never gives glass a picture", () => {
    expect(skinnedTexture(slot("SquarePlate", "", true), battered)).toBe("");
  });
});

describe("skinnedPaintMask", () => {
  it("uses the skin's own map of where paint goes", () => {
    expect(skinnedPaintMask(slot("SquarePlate"), battered)).toBe("Textures\\battered_plate_add.dds");
  });

  it("keeps the block's map where the skin has none, and without a skin", () => {
    expect(skinnedPaintMask(slot("EdgeStraight"), battered)).toBe("Textures\\plain_add.dds");
    expect(skinnedPaintMask(slot("SquarePlate"), undefined)).toBe("Textures\\plain_add.dds");
  });
});
