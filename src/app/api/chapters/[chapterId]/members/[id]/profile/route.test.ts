import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn() },
    memberProfile: { upsert: vi.fn() },
  },
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { PUT } from "./route";

const CHAPTER_ID = "chapter-1";
const MEMBER_ID = "member-1";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID, id: MEMBER_ID }) };

describe("CA member-profile PUT", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "admin-1" } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: { userId: "admin-1", capabilities: ["profile.review.approve"] },
    } as never);
    vi.mocked(prisma.member.findFirst).mockResolvedValue({
      id: MEMBER_ID,
      firstName: "Stored",
      lastName: "Member",
    } as never);
    vi.mocked(prisma.memberProfile.upsert).mockResolvedValue({ id: "profile-created" } as never);
  });

  it("uses stored member names when a photo-only request creates the first profile", async () => {
    const response = await PUT(new NextRequest("http://localhost/member-profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ memberPhotoUrl: "/uploads/chapter-1/member-1/photo-v1.png" }),
    }), params);

    expect(response.status).toBe(200);
    expect(prisma.memberProfile.upsert).toHaveBeenCalledWith({
      where: { memberId: MEMBER_ID },
      create: {
        memberId: MEMBER_ID,
        displayFirstName: "Stored",
        displayLastName: "Member",
        memberPhotoUrl: "/uploads/chapter-1/member-1/photo-v1.png",
      },
      update: { memberPhotoUrl: "/uploads/chapter-1/member-1/photo-v1.png" },
    });
  });
});
