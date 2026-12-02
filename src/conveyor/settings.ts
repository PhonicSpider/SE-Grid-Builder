// The one conveyor-line setting that is remembered between runs.

const KEY = "se-grid-builder.small-carries-all";

/** The part of the browser's storage used here, so a test can stand in for it. */
type Store = Pick<Storage, "getItem" | "setItem">;

/** Off unless the player has switched it on. */
export function readSmallCarriesAll(storage?: Store): boolean {
  try {
    return (storage ?? localStorage).getItem(KEY) === "yes";
  } catch {
    return false; // storage blocked: use the game's normal rule
  }
}

export function saveSmallCarriesAll(carriesAll: boolean, storage?: Store): void {
  try {
    (storage ?? localStorage).setItem(KEY, carriesAll ? "yes" : "no");
  } catch {
    // Not remembering is harmless; the box will be off again next time.
  }
}
