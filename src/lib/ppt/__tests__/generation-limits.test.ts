import { describe, it, expect } from "vitest";
import {
  checkPptGenerationRateLimit,
  PPT_GENERATION_DAILY_LIMIT,
  PPT_GENERATION_MONTHLY_LIMIT,
} from "../generation-limits";

describe("checkPptGenerationRateLimit", () => {
  it("allows when under both limits", () => {
    const result = checkPptGenerationRateLimit({ today: 2, thisMonth: 10 });
    expect(result.allowed).toBe(true);
  });

  it("blocks at daily limit", () => {
    const result = checkPptGenerationRateLimit({
      today: PPT_GENERATION_DAILY_LIMIT,
      thisMonth: 5,
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("Daily limit");
  });

  it("blocks at monthly limit", () => {
    const result = checkPptGenerationRateLimit({
      today: 0,
      thisMonth: PPT_GENERATION_MONTHLY_LIMIT,
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("Monthly limit");
  });
});
