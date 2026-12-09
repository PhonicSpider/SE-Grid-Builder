// The conveyor-line settings that are remembered between runs.

const KEY = "se-grid-builder.small-carries-all";
const BACKUPS_KEY = "se-grid-builder.show-backups";

/** The part of the browser's storage used here, so a test can stand in for it. */
type Store = Pick<Storage, "getItem" | "setItem">;

/** On unless the player has switched it off. */
export function readShowBackups(storage?: Store): boolean {
  try {
    return (storage ?? localStorage).getItem(BACKUPS_KEY) !== "no";
  } catch {
    return true;
  }
}

export function saveShowBackups(show: boolean, storage?: Store): void {
  try {
    (storage ?? localStorage).setItem(BACKUPS_KEY, show ? "yes" : "no");
  } catch {
    // Not remembering is harmless; the box will be on again next time.
  }
}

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
