/**
 * R11 / M34 — pure resolveEditHistory tie-breaking.
 *
 * For DESIGNATION rows, /slide-manager shows MAX(slide.updatedAt,
 * mapping.updatedAt, designation.updatedAt) along with the matching
 * editor's display name. Pure helper so we can pin the rules without
 * mounting the route or talking to a database.
 */
import { describe, it, expect } from "vitest";
import {
  resolveEditHistory,
  type EditHistoryCandidate,
} from "@/lib/slide-manager/resolve-edit-history";

const T_OLDEST = "2026-05-01T08:00:00.000Z";
const T_MID = "2026-05-04T08:00:00.000Z";
const T_NEWEST = "2026-05-06T08:00:00.000Z";

function c(at: string | null, by: string | null): EditHistoryCandidate {
  return { updatedAt: at, updatedBy: by };
}

describe("resolveEditHistory — MAX-of-three timestamp", () => {
  it("picks the latest timestamp across all three sources", () => {
    const result = resolveEditHistory([
      c(T_OLDEST, "Slide-Edit-Sasha"),
      c(T_NEWEST, "Mapping-Edit-Vivek"),
      c(T_MID, "Designation-Edit-Anita"),
    ]);
    expect(result.updatedAt).toBe(T_NEWEST);
    expect(result.updatedBy).toBe("Mapping-Edit-Vivek");
  });

  it("matches the picked name to the picked timestamp", () => {
    const result = resolveEditHistory([
      c(T_MID, "Slide-Edit-Sasha"),
      c(T_OLDEST, "Mapping-Edit-Vivek"),
      c(T_NEWEST, "Designation-Edit-Anita"),
    ]);
    expect(result.updatedAt).toBe(T_NEWEST);
    expect(result.updatedBy).toBe("Designation-Edit-Anita");
  });

  it("breaks ties in favour of the earlier-listed candidate (slide > mapping > designation)", () => {
    const sameTs = T_NEWEST;
    const result = resolveEditHistory([
      c(sameTs, "From-Slide"),
      c(sameTs, "From-Mapping"),
      c(sameTs, "From-Designation"),
    ]);
    expect(result.updatedAt).toBe(sameTs);
    // First-listed wins on equal-ms.
    expect(result.updatedBy).toBe("From-Slide");
  });

  it("falls back to next non-null candidate when later one has no timestamp", () => {
    const result = resolveEditHistory([
      c(T_NEWEST, "Slide-Edit"),
      c(null, "Mapping-Never-Edited"),
      c(null, "Designation-Never-Edited"),
    ]);
    expect(result.updatedAt).toBe(T_NEWEST);
    expect(result.updatedBy).toBe("Slide-Edit");
  });

  it("returns nulls when every candidate lacks a timestamp", () => {
    const result = resolveEditHistory([
      c(null, "X"),
      c(null, "Y"),
      c(null, "Z"),
    ]);
    expect(result).toEqual({ updatedAt: null, updatedBy: null });
  });

  it("returns null updatedBy when the latest candidate has no name", () => {
    const result = resolveEditHistory([
      c(T_OLDEST, "Sasha"),
      c(T_NEWEST, null),
      c(T_MID, "Vivek"),
    ]);
    expect(result.updatedAt).toBe(T_NEWEST);
    expect(result.updatedBy).toBeNull();
  });

  it("ignores invalid date strings without crashing", () => {
    const result = resolveEditHistory([
      c("not-a-date", "Garbage"),
      c(T_OLDEST, "Sasha"),
      c(null, "Skipped"),
    ]);
    expect(result.updatedAt).toBe(T_OLDEST);
    expect(result.updatedBy).toBe("Sasha");
  });

  it("accepts Date objects in addition to ISO strings", () => {
    const result = resolveEditHistory([
      { updatedAt: new Date(T_OLDEST), updatedBy: "Slide" },
      { updatedAt: new Date(T_NEWEST), updatedBy: "Mapping" },
    ]);
    expect(result.updatedAt).toBe(T_NEWEST);
    expect(result.updatedBy).toBe("Mapping");
  });

  it("returns nulls on empty input", () => {
    expect(resolveEditHistory([])).toEqual({
      updatedAt: null,
      updatedBy: null,
    });
  });
});
