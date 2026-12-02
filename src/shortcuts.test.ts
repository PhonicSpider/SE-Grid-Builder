import { describe, expect, it } from "vitest";
import { isTypingTarget } from "./shortcuts";

describe("isTypingTarget", () => {
  it("leaves the keys to boxes that are typed into", () => {
    for (const type of ["text", "search"]) expect(isTypingTarget({ tagName: "INPUT", type })).toBe(true);
    expect(isTypingTarget({ tagName: "SELECT" })).toBe(true);
    expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
  });

  it("keeps shortcuts working after a checkbox, slider, color or button was clicked", () => {
    for (const type of ["checkbox", "range", "color"]) expect(isTypingTarget({ tagName: "INPUT", type })).toBe(false);
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget({ tagName: "BODY" })).toBe(false);
  });
});
