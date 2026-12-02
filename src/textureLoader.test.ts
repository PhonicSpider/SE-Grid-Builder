import { afterEach, describe, expect, it, vi } from "vitest";
import { loadTexture, setDevelopmentTextureSource } from "./textureLoader";

describe("loadTexture", () => {
  afterEach(() => {
    setDevelopmentTextureSource(null);
    vi.unstubAllGlobals();
  });

  it("keeps the picture's colors as stored, because the game's alpha channel is not transparency", async () => {
    const decode = vi.fn(async () => ({ width: 1, height: 1 }));
    vi.stubGlobal("createImageBitmap", decode);
    setDevelopmentTextureSource(async () => new ArrayBuffer(4));

    const texture = await loadTexture("Textures/example_cm.dds");

    expect(texture).not.toBeNull();
    // Without this option the browser multiplies each color by its alpha, so a
    // texture whose alpha is nearly 0 (many are) comes out almost black.
    expect(decode).toHaveBeenCalledWith(expect.anything(), { premultiplyAlpha: "none" });
  });
});
