import { describe, expect, it, vi } from "vitest";
const write = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { user: { update: write }, chapterModuleSubscription: { upsert: write }, $transaction: write } }));
import { POST } from "../route";
describe("retired activation", () => {
  it("returns 410 with zero writes for arbitrary bypass payloads", async () => {
    const response = await POST();
    expect(response.status).toBe(410);
    expect(write).not.toHaveBeenCalled();
  });
});
