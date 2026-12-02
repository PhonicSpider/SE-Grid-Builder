// Which parts of the page keep the keyboard to themselves.

/** Controls whose own use of the keyboard does not clash with the app's shortcuts. */
const NOT_TYPED_INTO = ["checkbox", "radio", "range", "color", "button", "file"];

/** True while the keys belong to a box the player is typing or choosing in. */
export function isTypingTarget(target: { tagName: string; type?: string }): boolean {
  if (target.tagName === "SELECT" || target.tagName === "TEXTAREA") return true;
  return target.tagName === "INPUT" && !NOT_TYPED_INTO.includes(target.type ?? "text");
}
