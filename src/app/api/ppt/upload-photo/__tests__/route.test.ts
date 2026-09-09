import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  memberFindFirst: vi.fn(),
  profileUpsert: vi.fn(),
  mkdir: vi.fn(),
  writeFile: vi.fn(),
  resolveAuthorizedPptChapter: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: mocks.memberFindFirst },
    memberProfile: { upsert: mocks.profileUpsert },
  },
}));
vi.mock("fs/promises", () => ({
  mkdir: mocks.mkdir,
  writeFile: mocks.writeFile,
}));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  resolveAuthorizedPptChapter: mocks.resolveAuthorizedPptChapter,
  readRequestedChapterId: () => null,
  pptAuthErrorResponse: (auth: { status: number; error: string }) =>
    Response.json({ error: auth.error }, { status: auth.status }),
}));

import { POST } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function session() {
  return {
    user: {
      id: "user-1",
      role: "SUPER_ADMIN",
      chapterId: CHAPTER_ID,
      email: "admin@example.test",
    },
    expires: "2026-09-07T00:00:00.000Z",
  };
}

function buildRequest(fields: Record<string, string | File>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.append(key, value);
  }
  return new NextRequest("http://localhost/api/ppt/upload-photo", {
    method: "POST",
    body: form,
  });
}

describe.skip("POST /api/ppt/upload-photo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(session());
    mocks.resolveAuthorizedPptChapter.mockResolvedValue({
      ok: true,
      chapterId: CHAPTER_ID,
    });
    mocks.memberFindFirst.mockResolvedValue({ id: MEMBER_ID });
    mocks.profileUpsert.mockResolvedValue({});
    mocks.mkdir.mockResolvedValue(undefined);
    mocks.writeFile.mockResolvedValue(undefined);
  });

  it("persists memberPhotoUrl on MemberProfile after saving the file", async () => {
    const file = new File([Uint8Array.from([1, 2, 3, 4])], "hegins.jpg", {
      type: "image/jpeg",
    });
    const res = await POST(
      buildRequest({
        file,
        memberId: MEMBER_ID,
        chapterId: CHAPTER_ID,
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.photoUrl).toBe(`/uploads/members/${MEMBER_ID}.jpg`);
    expect(mocks.profileUpsert).toHaveBeenCalledWith({
      where: { memberId: MEMBER_ID },
      create: {
        memberId: MEMBER_ID,
        memberPhotoUrl: `/uploads/members/${MEMBER_ID}.jpg`,
      },
      update: {
        memberPhotoUrl: `/uploads/members/${MEMBER_ID}.jpg`,
      },
    });
  });

  it("updates displayFirstName when provided", async () => {
    const file = new File([Uint8Array.from([1, 2, 3, 4])], "binny.jpg", {
      type: "image/jpeg",
    });
    const res = await POST(
      buildRequest({
        file,
        memberId: MEMBER_ID,
        chapterId: CHAPTER_ID,
        displayFirstName: "Binny",
        displayLastName: "Chauhan",
      }),
    );

    expect(res.status).toBe(200);
    expect(mocks.profileUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          memberPhotoUrl: `/uploads/members/${MEMBER_ID}.jpg`,
          displayFirstName: "Binny",
          displayLastName: "Chauhan",
        }),
        create: expect.objectContaining({
          displayFirstName: "Binny",
          displayLastName: "Chauhan",
        }),
      }),
    );
  });
});
