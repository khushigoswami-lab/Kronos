import { describe, expect, test } from "vitest";
import { GET } from "../route";

describe("GET /api/public/vouchers/validate", () => {
  test("returns 410 Gone directing callers to request a persisted purchase quote", async () => {
    const response = await GET();

    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({
      error: "Request a purchase quote with your voucher code",
    });
  });
});
