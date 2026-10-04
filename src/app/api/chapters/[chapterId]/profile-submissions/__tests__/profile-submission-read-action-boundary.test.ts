import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorizeChapterAction, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
  mockPrisma: {
    profileSubmission: {
      count: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    profileSnapshot: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/utils", () => ({ titleCaseName: (value: string) => value }));
vi.mock("@/lib/profile-snapshot", () => ({ snapshotMemberProfile: vi.fn() }));
vi.mock("@/lib/profile-preservation", () => ({
  acquireProfileMemberLock: vi.fn(),
  appendProfileRevision: vi.fn(),
  buildPreservationEnvelope: vi.fn(),
}));

import { GET as getCollection } from "../route";
import { GET as getDetail } from "../[id]/route";

const CHAPTER_ID = "chapter-a";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };
const detailParams = { params: Promise.resolve({ chapterId: CHAPTER_ID, id: "submission-a" }) };

type ProfileSubmissionLookupArgs = {
  where?: {
    id?: string;
    memberProfile?: { is?: { member?: { is?: { chapterId?: string } } } };
  };
};

const actor = { userId: "live-actor" };

function deny(status: number) {
  mockAuthorizeChapterAction.mockResolvedValue({
    ok: false,
    response: new Response(JSON.stringify({ error: status === 401 ? "Unauthorized" : "Forbidden" }), { status }),
  });
}

describe("profile submission GET action boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "cached-admin", role: "CHAPTER_ADMIN" } });
    mockAuthorizeChapterAction.mockResolvedValue({ ok: true, actor });
    mockPrisma.profileSubmission.findMany.mockResolvedValue([]);
    mockPrisma.profileSubmission.count.mockResolvedValue(0);
    mockPrisma.profileSubmission.findFirst.mockResolvedValue({
      id: "submission-a",
      status: "PENDING",
      memberProfile: {
        member: { id: "member-a", firstName: "A", lastName: "Member", company: "A Co", chapterId: CHAPTER_ID },
      },
      reviewer: null,
    });
  });

  it("denies unauthenticated collection and detail requests before profile queries", async () => {
    mockAuth.mockResolvedValue(null);
    deny(401);

    expect((await getCollection(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions`), params)).status).toBe(401);
    expect((await getDetail(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions/submission-a`), detailParams)).status).toBe(401);

    expect(mockPrisma.profileSubmission.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.profileSubmission.count).not.toHaveBeenCalled();
    expect(mockPrisma.profileSubmission.findFirst).not.toHaveBeenCalled();
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(null, CHAPTER_ID, "member.read");
  });

  it("denies a foreign chapter before collection or detail queries", async () => {
    deny(403);

    expect((await getCollection(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions?status=INVALID`), params)).status).toBe(403);
    expect((await getDetail(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions/submission-a`), detailParams)).status).toBe(403);

    expect(mockPrisma.profileSubmission.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.profileSubmission.count).not.toHaveBeenCalled();
    expect(mockPrisma.profileSubmission.findFirst).not.toHaveBeenCalled();
  });

  it("uses member.read for all roles and preserves collection/detail reads", async () => {
    const collection = await getCollection(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions`),
      params,
    );
    const detail = await getDetail(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions/submission-a`),
      detailParams,
    );

    expect(collection.status).toBe(200);
    expect(detail.status).toBe(200);
    expect(mockAuthorizeChapterAction).toHaveBeenNthCalledWith(
      1,
      { user: { id: "cached-admin", role: "CHAPTER_ADMIN" } },
      CHAPTER_ID,
      "member.read",
    );
    expect(mockAuthorizeChapterAction).toHaveBeenNthCalledWith(
      2,
      { user: { id: "cached-admin", role: "CHAPTER_ADMIN" } },
      CHAPTER_ID,
      "member.read",
    );
  });

  it("does not materialize a foreign nested submission while resolving the requested chapter", async () => {
    mockPrisma.profileSubmission.findFirst.mockImplementation(
      async (args: ProfileSubmissionLookupArgs) => {
        const scopedChapterId = args.where?.memberProfile?.is?.member?.is?.chapterId;
        if (scopedChapterId !== CHAPTER_ID) {
          throw new Error("foreign submission detail query was not chapter-scoped");
        }
        return null;
      },
    );

    const response = await getDetail(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions/submission-b`),
      { params: Promise.resolve({ chapterId: CHAPTER_ID, id: "submission-b" }) },
    );

    expect(response.status).toBe(404);
    expect(mockPrisma.profileSubmission.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: "submission-b",
        memberProfile: { is: { member: { is: { chapterId: CHAPTER_ID } } } },
      }),
    }));
  });

  it("keeps an authorized own-chapter request for a missing nested submission opaque", async () => {
    mockPrisma.profileSubmission.findFirst.mockResolvedValue(null);

    const response = await getDetail(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions/foreign-submission`),
      { params: Promise.resolve({ chapterId: CHAPTER_ID, id: "foreign-submission" }) },
    );

    expect(response.status).toBe(404);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "member.read");
  });
});
