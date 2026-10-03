import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("middleware root entry", () => {
  const source = readFileSync(
    join(process.cwd(), "src/middleware.ts"),
    "utf8",
  );

  it("does not redirect / to /login", () => {
    expect(source).not.toMatch(
      /pathname\s*===\s*["']\/['"][\s\S]{0,120}redirect\([^)]*\/login/,
    );
  });

  it("includes / in the matcher so authenticated root visits can be redirected", () => {
    // Matcher must cover the bare root path (not exclude it via `$`).
    expect(source).toMatch(/matcher:\s*\[[\s\S]*["']\/['"]/);
  });

  it("does not exempt the whole private PPT API tree from middleware", () => {
    expect(source).not.toContain("api/ppt|");
  });
});