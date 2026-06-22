import { describe, test, expect } from "vitest";
import { memberQuerySchema } from "./member";

describe("memberQuerySchema — limit cap", () => {
  test("limit=200 parses OK", () => {
    const r = memberQuerySchema.safeParse({ limit: 200 });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.limit).toBe(200);
  });

  test("limit=100 parses OK", () => {
    const r = memberQuerySchema.safeParse({ limit: 100 });
    expect(r.success).toBe(true);
  });

  test("limit=201 is rejected", () => {
    const r = memberQuerySchema.safeParse({ limit: 201 });
    expect(r.success).toBe(false);
  });

  test("omitted limit defaults to 20", () => {
    const r = memberQuerySchema.safeParse({});
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.limit).toBe(20);
  });
});
