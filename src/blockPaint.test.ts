import { describe, expect, it } from "vitest";
import { paintedColor, paintStrength } from "./blockPaint";
import { DEFAULT_PAINT, type PaintColor } from "./color";

/** The grey the game's armor pictures are drawn in (144 out of 255). */
const GREY = 144 / 255;
const white: PaintColor = { hue: 0, saturation: 0, value: 1 };
const red: PaintColor = { hue: 0, saturation: 1, value: 0.8 };

describe("paintStrength", () => {
  it("paints fully where the mask says so and the surface is not metal", () => {
    expect(paintStrength(1, 0)).toBe(1);
    expect(paintStrength(1, 0.4)).toBe(1);
  });

  it("does not paint where the mask says no", () => {
    expect(paintStrength(0, 0)).toBe(0);
  });

  it("fades paint out as the surface turns to metal, as the game does", () => {
    expect(paintStrength(1, 0.55)).toBeCloseTo(0.5);
    expect(paintStrength(1, 0.7)).toBeCloseTo(0);
    expect(paintStrength(1, 1)).toBe(0);
  });
});

describe("paintedColor", () => {
  it("leaves the standard grey as it is under the game's default paint", () => {
    const result = paintedColor([GREY, GREY, GREY], 1, DEFAULT_PAINT);
    for (const channel of result) expect(channel).toBeCloseTo(GREY);
  });

  it("turns light wear and dirt white under white paint", () => {
    const result = paintedColor([0.5, 0.48, 0.46], 1, white);
    for (const channel of result) expect(channel).toBeCloseTo(1);
  });

  it("replaces the picture's own color with the paint color, keeping its brightness", () => {
    // Brightness is the strongest channel (0.5), shifted by the paint (0.8 - 0.45).
    const [r, g, b] = paintedColor([0.2, 0.5, 0.3], 1, red);
    expect(r).toBeCloseTo(0.85);
    expect(g).toBeCloseTo(0);
    expect(b).toBeCloseTo(0);
  });

  it("keeps the picture where there is no paint", () => {
    expect(paintedColor([0.9, 0.7, 0.2], 0, red)).toEqual([0.9, 0.7, 0.2]);
  });
});
