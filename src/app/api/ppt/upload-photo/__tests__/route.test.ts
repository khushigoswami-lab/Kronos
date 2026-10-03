import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  writeFile: vi.fn(),
  mkdir: vi.fn(),
  memberFindFirst: vi.fn(),
  profileUpsert: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("fs/promises", () => ({ writeFile: mocks.writeFile, mkdir: mocks.mkdir }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: mocks.memberFindFirst },
    memberProfile: { upsert: mocks.profileUpsert },
  },
}));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  readRequestedChapterId: vi.fn(),
  resolveAuthorizedPptChapter: vi.fn(),
  pptAuthErrorResponse: vi.fn(),
}));

import { POST } from "../route";

describe("legacy PPT photo upload retirement", () => {
  it("returns 410 without authorizing, writing public bytes, or changing a profile", async () => {
    const response = await POST();

    expect(response.status).toBe(410);
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(mocks.memberFindFirst).not.toHaveBeenCalled();
    expect(mocks.writeFile).not.toHaveBeenCalled();
    expect(mocks.profileUpsert).not.toHaveBeenCalled();
  });
});
