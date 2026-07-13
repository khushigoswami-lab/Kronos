import { describe, it, expect } from "vitest";
import {
  resolveSlotPreviewText,
  resolveSlotFontStyle,
  resolveSlotVerticalAlign,
} from "../slot-render-helpers";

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

describe("resolveSlotFontStyle", () => {
  it("returns 'normal' for non-bold, non-italic", () => {
    expect(resolveSlotFontStyle({ weight: 400 })).toBe("normal");
  });

  it("returns 'bold' for weight >= 600, not italic", () => {
    expect(resolveSlotFontStyle({ weight: 700 })).toBe("bold");
  });

  it("returns 'italic' for italic, weight < 600", () => {
    expect(resolveSlotFontStyle({ weight: 400, italic: true })).toBe("italic");
  });

  it("returns 'italic bold' for italic + weight >= 600", () => {
    expect(resolveSlotFontStyle({ weight: 700, italic: true })).toBe("italic bold");
  });
});

describe("resolveSlotVerticalAlign", () => {
  it("returns the slot's own verticalAlign when set", () => {
    expect(resolveSlotVerticalAlign({ verticalAlign: "bottom" }, "title")).toBe("bottom");
  });

  it("defaults body to 'top' when unset", () => {
    expect(resolveSlotVerticalAlign({}, "body")).toBe("top");
  });

  it("defaults title/subtitle to 'middle' when unset", () => {
    expect(resolveSlotVerticalAlign({}, "title")).toBe("middle");
    expect(resolveSlotVerticalAlign({}, "subtitle")).toBe("middle");
  });
});
