// How the game puts paint (and metal) on a block's picture.
//
// The rules come from reading the shader source the game ships with
// (Content/Shaders/Geometry/Materials/PixelUtilsMaterials.hlsli in the player's
// own install). In short:
//   * The colour picture's fourth channel says how METAL each spot is.
//   * The "add maps" picture's fourth channel says where PAINT goes.
//   * Metal takes less paint: full up to 0.4 metal, none from 0.7.
//   * Painting throws away the picture's own color, keeps its brightness,
//     shifts that brightness by the paint's, and applies the paint's hue.
// The shader keeps only the brightness. How the game turns its stored
// saturation into the final one happens outside the shader, so using the
// picker's saturation here is our own reading of it.
//
// The same rules are written twice: as plain functions (so they can be tested)
// and as shader code (so the graphics card can run them for every pixel).

import * as THREE from "three";
import { DEFAULT_PAINT, type PaintColor } from "./color";

/** Up to this much metal, paint covers fully. */
const FULL_PAINT_METAL = 0.4;
/** Over this much more metal, paint fades to nothing. */
const PAINT_FADE_METAL = 0.3;

/** A color as three numbers from 0 to 1, as stored in a picture (sRGB). */
export type Rgb = [number, number, number];

const clamp01 = (number: number) => Math.min(1, Math.max(0, number));
const toLinear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
const toSrgb = (channel: number) => (channel <= 0.0031308 ? channel * 12.92 : channel ** (1 / 2.4) * 1.055 - 0.055);

/** How strongly a spot is painted (0 to 1), from its paint mask and how metal it is. */
export function paintStrength(mask: number, metal: number): number {
  return mask * (1 - clamp01((metal - FULL_PAINT_METAL) / PAINT_FADE_METAL));
}

/** One spot of a block's picture after painting. `strength` comes from `paintStrength`. */
export function paintedColor(texel: Rgb, strength: number, paint: PaintColor): Rgb {
  if (strength <= 0) return texel;
  const brightness = clamp01(Math.max(...texel) + paint.value - DEFAULT_PAINT.value);
  const painted = [0, 2 / 3, 1 / 3].map((shift) => {
    const ramp = clamp01(Math.abs(((paint.hue + shift) % 1) * 6 - 3) - 1);
    return brightness * (1 - paint.saturation + paint.saturation * ramp);
  });
  // The blend happens in light amounts ("linear"), not in stored picture values.
  return texel.map((channel, index) => toSrgb(toLinear(channel) * (1 - strength) + toLinear(painted[index]) * strength)) as Rgb;
}

/** Stands in for a missing paint mask: "no paint anywhere". */
const NO_PAINT_MASK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
NO_PAINT_MASK.needsUpdate = true;

// The shader version of the two functions above.
const SHADER_FUNCTIONS = /* glsl */ `
uniform sampler2D paintMask;
uniform vec3 paintShift; // hue, saturation, brightness change

vec3 storedFromLinear(vec3 color) {
  return mix(color * 12.92, pow(color, vec3(1.0 / 2.4)) * 1.055 - 0.055, step(0.0031308, color));
}
vec3 linearFromStored(vec3 color) {
  return mix(color / 12.92, pow((color + 0.055) / 1.055, vec3(2.4)), step(0.04045, color));
}
`;

const SHADER_PAINT = /* glsl */ `
vec4 colorMetal = texture2D(map, vMapUv); // rgb = color (already linear), a = metal
float strength = texture2D(paintMask, vMapUv).a
  * (1.0 - clamp((colorMetal.a - ${FULL_PAINT_METAL.toFixed(1)}) / ${PAINT_FADE_METAL.toFixed(1)}, 0.0, 1.0));
vec3 stored = storedFromLinear(colorMetal.rgb);
float brightness = clamp(max(stored.r, max(stored.g, stored.b)) + paintShift.z, 0.0, 1.0);
vec3 ramp = clamp(abs(fract(paintShift.x + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
vec3 painted = linearFromStored(brightness * mix(vec3(1.0), ramp, paintShift.y));
diffuseColor.rgb *= mix(colorMetal.rgb, painted, strength);
// The picture's fourth channel is metal, not see-through-ness, so opacity is left alone.
`;

/**
 * Makes a material draw a game picture the way the game does: painted where the
 * mask says, and metal where the picture says.
 */
export function usePaintedPicture(
  material: THREE.MeshStandardMaterial,
  picture: THREE.Texture,
  mask: THREE.Texture | null,
  paint: PaintColor,
): void {
  const uniforms = {
    paintMask: { value: mask ?? NO_PAINT_MASK },
    paintShift: { value: new THREE.Vector3(paint.hue, paint.saturation, paint.value - DEFAULT_PAINT.value) },
  };
  material.map = picture;
  material.color.set(0xffffff); // the paint is applied in the shader instead
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SHADER_FUNCTIONS}`)
      .replace("#include <map_fragment>", SHADER_PAINT)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = colorMetal.a;");
  };
  // All painted materials share one compiled shader; only their numbers differ.
  material.customProgramCacheKey = () => "painted-block";
  material.needsUpdate = true;
}
