import { describe, it, expect } from "vitest";
import {
  resolveDroppedAtTransition,
  droppedAtForSoftDelete,
} from "../drop-tracking";

describe("resolveDroppedAtTransition", () => {
  it("sets droppedAt when transitioning INTO INACTIVE from ACTIVE", () => {
    const result = resolveDroppedAtTransition({
      currentStatus: "ACTIVE",
      nextStatus: "INACTIVE",
      currentDroppedAt: null,
    });
    expect(result).toBeInstanceOf(Date);
  });

  it("sets droppedAt when transitioning from ON_LEAVE into INACTIVE", () => {
    const result = resolveDroppedAtTransition({
      currentStatus: "ON_LEAVE",
      nextStatus: "INACTIVE",
      currentDroppedAt: null,
    });
    expect(result).toBeInstanceOf(Date);
  });

  it("leaves droppedAt unchanged when already INACTIVE (no transition)", () => {
    const existing = new Date("2026-01-15");
    const result = resolveDroppedAtTransition({
      currentStatus: "INACTIVE",
      nextStatus: "INACTIVE",
      currentDroppedAt: existing,
    });
    expect(result).toBeUndefined();
  });

  it("does NOT set droppedAt for ON_LEAVE (not a drop)", () => {
    const result = resolveDroppedAtTransition({
      currentStatus: "ACTIVE",
      nextStatus: "ON_LEAVE",
      currentDroppedAt: null,
    });
    expect(result).toBeUndefined();
  });

  it("clears droppedAt on re-activation", () => {
    const result = resolveDroppedAtTransition({
      currentStatus: "INACTIVE",
      nextStatus: "ACTIVE",
      currentDroppedAt: new Date("2026-01-15"),
    });
    expect(result).toBeNull();
  });

  it("leaves droppedAt untouched on re-activation when it was never set", () => {
    const result = resolveDroppedAtTransition({
      currentStatus: "INACTIVE",
      nextStatus: "ACTIVE",
      currentDroppedAt: null,
    });
    expect(result).toBeUndefined();
  });

  it("returns undefined when no next status is provided", () => {
    const result = resolveDroppedAtTransition({
      currentStatus: "ACTIVE",
      nextStatus: undefined,
      currentDroppedAt: null,
    });
    expect(result).toBeUndefined();
  });
});

describe("droppedAtForSoftDelete", () => {
  it("keeps the original drop date when already set", () => {
    const original = new Date("2026-01-15");
    expect(droppedAtForSoftDelete(original)).toBe(original);
  });

  it("sets a new drop date when none exists", () => {
    expect(droppedAtForSoftDelete(null)).toBeInstanceOf(Date);
  });
});
