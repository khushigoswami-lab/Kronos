// Tests for the draft serialization + relative-time helpers used by the
// ProfileForm autosave / restore prompt (Section 4 of the
// 2026-04-27 profile-page-refresh plan).

import { describe, it, expect } from "vitest";
import {
  serializeFormToDraftData,
  parseDraftDataToFormData,
  formatRelativeTime,
  type ProfileDraftPayload,
} from "./profileDraft";
import { EMPTY_PROFILE_FORM, type ProfileFormData } from "./profilePayload";

const FILLED: ProfileFormData = {
  ...EMPTY_PROFILE_FORM,
  displayFirstName: "Sasha",
  displayLastName: "Goyal",
  companyName: "TechnoDoc Solutions",
  presentingCategory: "Web Development",
  maritalStatus: "MARRIED",
  spouse: { name: "Aisha" },
  children: [{ name: "Arjun", dob: "2020-05-01" }],
  parents: { motherName: "Priya" },
  productPhotos: ["/uploads/p1.jpg"],
};

describe("serializeFormToDraftData", () => {
  it("wraps form + toggles into a stable payload shape", () => {
    const out = serializeFormToDraftData(FILLED, true, true);
    expect(out).toEqual({
      form: FILLED,
      hasChildren: true,
      hasParents: true,
    });
  });

  it("preserves toggles even when arrays are empty", () => {
    const out = serializeFormToDraftData(EMPTY_PROFILE_FORM, false, true);
    expect(out.hasChildren).toBe(false);
    expect(out.hasParents).toBe(true);
  });
});

describe("parseDraftDataToFormData", () => {
  it("round-trips with serializeFormToDraftData", () => {
    const wire = serializeFormToDraftData(FILLED, true, false);
    const back = parseDraftDataToFormData(wire);
    expect(back).not.toBeNull();
    const payload = back as ProfileDraftPayload;
    expect(payload.form).toEqual(FILLED);
    expect(payload.hasChildren).toBe(true);
    expect(payload.hasParents).toBe(false);
  });

  it("fills in EMPTY_PROFILE_FORM defaults for missing form fields", () => {
    const wire = { form: { displayFirstName: "Only" }, hasChildren: false, hasParents: false };
    const back = parseDraftDataToFormData(wire);
    expect(back).not.toBeNull();
    const payload = back as ProfileDraftPayload;
    expect(payload.form.displayFirstName).toBe("Only");
    expect(payload.form.displayLastName).toBe("");
    expect(payload.form.officeAddress).toEqual({});
    expect(payload.form.children).toEqual([]);
  });

  it("returns null for non-object input", () => {
    expect(parseDraftDataToFormData(null)).toBeNull();
    expect(parseDraftDataToFormData(undefined)).toBeNull();
    expect(parseDraftDataToFormData("oops")).toBeNull();
    expect(parseDraftDataToFormData([1, 2])).toBeNull();
  });

  it("returns null when form key is missing or wrong-shaped", () => {
    expect(parseDraftDataToFormData({})).toBeNull();
    expect(parseDraftDataToFormData({ form: "not an object" })).toBeNull();
    expect(parseDraftDataToFormData({ form: [1] })).toBeNull();
  });

  it("coerces non-boolean toggle values", () => {
    const back = parseDraftDataToFormData({
      form: {},
      hasChildren: 1,
      hasParents: "yes",
    });
    expect(back).not.toBeNull();
    expect(back!.hasChildren).toBe(true);
    expect(back!.hasParents).toBe(true);
  });
});

describe("formatRelativeTime", () => {
  // Anchor: 2026-04-27 12:00:00 local. Use this as `now` for stable output.
  const NOW = new Date("2026-04-27T12:00:00");

  it("returns empty string for empty / invalid input", () => {
    expect(formatRelativeTime("", NOW)).toBe("");
    expect(formatRelativeTime(null, NOW)).toBe("");
    expect(formatRelativeTime(undefined, NOW)).toBe("");
    expect(formatRelativeTime("garbage", NOW)).toBe("");
  });

  it("'just now' for very recent timestamps", () => {
    const recent = new Date(NOW.getTime() - 10 * 1000).toISOString();
    expect(formatRelativeTime(recent, NOW)).toBe("just now");
  });

  it("minutes ago", () => {
    const fiveMin = new Date(NOW.getTime() - 5 * 60 * 1000).toISOString();
    expect(formatRelativeTime(fiveMin, NOW)).toBe("5 minutes ago");
    const oneMin = new Date(NOW.getTime() - 60 * 1000).toISOString();
    expect(formatRelativeTime(oneMin, NOW)).toBe("1 minute ago");
  });

  it("hours ago — same day", () => {
    const twoHr = new Date(NOW.getTime() - 2 * 60 * 60 * 1000).toISOString();
    expect(formatRelativeTime(twoHr, NOW)).toBe("2 hours ago");
  });

  it("yesterday", () => {
    const yest = new Date("2026-04-26T20:00:00").toISOString();
    expect(formatRelativeTime(yest, NOW)).toBe("yesterday");
  });

  it("days ago for sub-week range", () => {
    const threeDays = new Date("2026-04-24T12:00:00").toISOString();
    expect(formatRelativeTime(threeDays, NOW)).toBe("3 days ago");
  });

  it("absolute date for older than a week", () => {
    const old = new Date("2026-03-12T08:00:00").toISOString();
    const out = formatRelativeTime(old, NOW);
    expect(out).toMatch(/^on Mar 12, 2026$/);
  });
});
