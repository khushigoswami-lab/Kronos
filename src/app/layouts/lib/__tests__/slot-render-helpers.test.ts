import { describe, it, expect } from "vitest";
import { resolveSlotPreviewText } from "../slot-render-helpers";

describe("resolveSlotPreviewText", () => {
  it("returns the slot's own text when set", () => {
    expect(resolveSlotPreviewText({ kind: "title", text: "Welcome to Kronos" })).toBe(
      "Welcome to Kronos",
    );
  });

  it("falls back to the mock string for the slot kind when text is unset", () => {
    expect(resolveSlotPreviewText({ kind: "title" })).toBe("Slide Title");
    expect(resolveSlotPreviewText({ kind: "subtitle" })).toBe("Subtitle copy goes here");
  });

  it("falls back to the mock string when text is an empty string", () => {
    expect(resolveSlotPreviewText({ kind: "title", text: "" })).toBe("Slide Title");
  });
});
