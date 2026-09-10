import { describe, it, expect } from "vitest";
import { isPublicChapterSlugPath } from "@/lib/public-chapter-slugs";

describe("isPublicChapterSlugPath — middleware public-route detection", () => {
  it("accepts /kronos (known chapter slug)", () => {
    expect(isPublicChapterSlugPath("/kronos")).toBe(true);
  });

  it("accepts /kronos/<segment> (member-level)", () => {
    expect(isPublicChapterSlugPath("/kronos/mem-nirav-abc123")).toBe(true);
  });

  it("accepts trailing slash on root slug", () => {
    expect(isPublicChapterSlugPath("/kronos/")).toBe(true);
  });

  it("rejects unknown slugs (e.g. /someother-chapter)", () => {
    expect(isPublicChapterSlugPath("/someother-chapter")).toBe(false);
  });

  it("rejects dashboard routes like /settings, /seating, /traffic-lights", () => {
    expect(isPublicChapterSlugPath("/settings")).toBe(false);
    expect(isPublicChapterSlugPath("/seating")).toBe(false);
    expect(isPublicChapterSlugPath("/traffic-lights")).toBe(false);
  });

  it("rejects chapter-prefixed dashboard routes like /kronos/members, /kronos/slide-rules, /kronos/roles", () => {
    expect(isPublicChapterSlugPath("/kronos/members")).toBe(false);
    expect(isPublicChapterSlugPath("/kronos/slide-rules")).toBe(false);
    expect(isPublicChapterSlugPath("/kronos/roles")).toBe(false);
    expect(isPublicChapterSlugPath("/kronos/seating")).toBe(false);
    expect(isPublicChapterSlugPath("/kronos/settings")).toBe(false);
  });

  it("rejects deep paths beyond <slug>/<segment>", () => {
    expect(isPublicChapterSlugPath("/kronos/abc/def")).toBe(false);
  });

  it("rejects API and known prefixed routes", () => {
    expect(isPublicChapterSlugPath("/api/chapters")).toBe(false);
    expect(isPublicChapterSlugPath("/api/auth/session")).toBe(false);
  });

  it("rejects empty / root", () => {
    expect(isPublicChapterSlugPath("/")).toBe(false);
    expect(isPublicChapterSlugPath("")).toBe(false);
  });

  it("rejects uppercase slug (regex is lowercase-only)", () => {
    expect(isPublicChapterSlugPath("/Kronos")).toBe(false);
  });
});
