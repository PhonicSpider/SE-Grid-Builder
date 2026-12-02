import { describe, expect, it } from "vitest";
import { readSmallCarriesAll, saveSmallCarriesAll } from "./settings";

/** A stand-in for the browser's storage. */
function memory() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

/** Storage that is switched off: every use throws. */
const blocked = {
  getItem: (): string | null => {
    throw new Error("blocked");
  },
  setItem: (): void => {
    throw new Error("blocked");
  },
};

describe("the small conveyor setting", () => {
  it("is off until it has been switched on", () => {
    expect(readSmallCarriesAll(memory())).toBe(false);
  });

  it("is remembered under its own key", () => {
    const storage = memory();

    saveSmallCarriesAll(true, storage);

    expect(storage.values.has("se-grid-builder.small-carries-all")).toBe(true);
    expect(readSmallCarriesAll(storage)).toBe(true);
    saveSmallCarriesAll(false, storage);
    expect(readSmallCarriesAll(storage)).toBe(false);
  });

  it("is off, and does not fail, when storage is blocked", () => {
    expect(() => saveSmallCarriesAll(true, blocked)).not.toThrow();
    expect(readSmallCarriesAll(blocked)).toBe(false);
  });
});
