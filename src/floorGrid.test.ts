import { describe, expect, it } from "vitest";
import { gridFade } from "./floorGrid";

describe("gridFade", () => {
  it("always fades out over a stretch, never in one step", () => {
    for (const distance of [0, 5, 50, 500]) {
      const { start, end } = gridFade(distance);
      expect(end).toBeGreaterThan(start);
    }
  });

  it("keeps a close view's grid at least as wide as the old 60 cell floor", () => {
    expect(gridFade(0).start).toBeGreaterThanOrEqual(30);
  });

  it("reaches further the further the camera is, so a zoomed-out ship still sits on grid", () => {
    expect(gridFade(300).end).toBeGreaterThan(gridFade(30).end);
  });
});
