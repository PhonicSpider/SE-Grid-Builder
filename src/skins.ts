// Armor skins on the drawn blocks.
//
// A skin (see `SkinInfo.textures`) lists, for some of the materials the block
// models use, a different colour texture. Wherever a model has such a material,
// the skin's picture is drawn in place of the block's own.

import type { SkinInfo } from "./catalog";
import type { MaterialSlot } from "./modelLoader";

/**
 * The texture path to draw a material slot with: the skin's picture when the
 * skin covers the slot's material, otherwise the slot's own. Glass never gets a picture.
 */
export function skinnedTexture(slot: MaterialSlot, skin: SkinInfo | undefined): string {
  if (slot.glass || !skin) return slot.texture;
  const replacement = skin.textures.find((texture) => texture.material === slot.material);
  return replacement ? replacement.path : slot.texture;
}

/** The "where paint goes" picture to use for a slot: the skin's own, otherwise the slot's. */
export function skinnedPaintMask(slot: MaterialSlot, skin: SkinInfo | undefined): string {
  if (slot.glass || !skin) return slot.paintMask;
  const replacement = skin.paint_masks.find((mask) => mask.material === slot.material);
  return replacement ? replacement.path : slot.paintMask;
}
