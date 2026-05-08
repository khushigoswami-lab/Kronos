import { describe, it, expect } from "vitest";
import { resolveStaticFields } from "../resolveStaticFields";

describe("resolveStaticFields (R12 — per-templateKey custom slide forms)", () => {
  it("returns image_path + full_slide for image_slide template", () => {
    const fields = resolveStaticFields("image_slide");
    expect(fields).toEqual([
      { key: "image_path", label: "Image URL or path", type: "text" },
      { key: "full_slide", label: "Full-bleed (fills entire slide)", type: "toggle" },
    ]);
  });

  it("returns single title field for title_only template", () => {
    expect(resolveStaticFields("title_only")).toEqual([
      { key: "title", label: "Title", type: "text" },
    ]);
  });

  it("returns title + content textarea for text_content template", () => {
    expect(resolveStaticFields("text_content")).toEqual([
      { key: "title", label: "Title", type: "text" },
      { key: "content", label: "Bullet points (one per line)", type: "textarea" },
    ]);
  });

  it("returns value + label inputs for big_value template", () => {
    expect(resolveStaticFields("big_value")).toEqual([
      { key: "value", label: "Value", type: "text" },
      { key: "label", label: "Label", type: "text" },
    ]);
  });

  it("falls back to a single label field when templateKey is null (custom DESIGNATION)", () => {
    expect(resolveStaticFields(null)).toEqual([
      { key: "label", label: "Display label", type: "text" },
    ]);
  });

  it("falls back to a single label field when templateKey is undefined", () => {
    expect(resolveStaticFields(undefined)).toEqual([
      { key: "label", label: "Display label", type: "text" },
    ]);
  });

  it("falls back to a single label field for an unknown templateKey", () => {
    expect(resolveStaticFields("some_future_template")).toEqual([
      { key: "label", label: "Display label", type: "text" },
    ]);
  });
});
