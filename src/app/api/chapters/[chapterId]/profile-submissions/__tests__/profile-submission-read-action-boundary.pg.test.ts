import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth } = vi.hoisted(() => ({ mockAuth: vi.fn() }));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/utils", () => ({ titleCaseName: (value: string) => value }));
vi.mock("@/lib/profile-snapshot", () => ({ snapshotMemberProfile: vi.fn() }));
vi.mock("@/lib/profile-preservation", () => ({
  acquireProfileMemberLock: vi.fn(),
  appendProfileRevision: vi.fn(),
  buildPreservationEnvelope: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { GET as getCollection } from "../route";
import { GET as getDetail } from "../[id]/route";

const expectedDatabaseUrl = "postgresql://profile_fixture:profile_fixture@127.0.0.1:55605/bni_profile_guard_review";
const fixtureDatabaseUrl = process.env.BNI_PROFILE_SUBMISSION_GUARD_TEST_DATABASE_URL;
const describeWithOwnedFixture = fixtureDatabaseUrl === undefined ? describe.skip : describe;

let chapterAId = "";
let chapterBId = "";
let submissionAId = "";
let submissionBId = "";
let superAdminId = "";
let chapterAdminAId = "";
let ltAId = "";
let inactiveAdminId = "";
let prismaConnected = false;

function session(userId: string, staleRole: "SUPER_ADMIN" | "LT_MEMBER") {
  mockAuth.mockResolvedValue({ user: { id: userId, role: staleRole } });
}

function collection(chapterId: string) {
  return getCollection(
    new NextRequest(`http://localhost/api/chapters/${chapterId}/profile-submissions`),
    { params: Promise.resolve({ chapterId }) },
  );
}

function detail(chapterId: string, submissionId: string) {
  return getDetail(
    new NextRequest(`http://localhost/api/chapters/${chapterId}/profile-submissions/${submissionId}`),
    { params: Promise.resolve({ chapterId, id: submissionId }) },
  );
}

// This destructive fixture runs only when its explicit owned-database opt-in is set.
describeWithOwnedFixture("profile submission GET handlers with live PostgreSQL authority", () => {
  beforeAll(async () => {
    expect(fixtureDatabaseUrl).toBe(expectedDatabaseUrl);
    expect(process.env.DATABASE_URL).toBe(expectedDatabaseUrl);
    await prisma.$connect();
    prismaConnected = true;
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await prisma.profileSubmission.deleteMany();
    await prisma.memberProfile.deleteMany();
    await prisma.user.deleteMany();
    await prisma.member.deleteMany();
    await prisma.chapter.deleteMany();

    const [chapterA, chapterB] = await Promise.all([
      prisma.chapter.create({ data: { name: "Chapter A", slug: "profile-guard-a" } }),
      prisma.chapter.create({ data: { name: "Chapter B", slug: "profile-guard-b" } }),
    ]);
    chapterAId = chapterA.id;
    chapterBId = chapterB.id;

    const [memberA, memberB] = await Promise.all([
      prisma.member.create({ data: {
        chapterId: chapterAId, firstName: "A", lastName: "Member", email: "a-member@example.test",
        company: "A Co", category: "Services", joinDate: new Date("2026-01-01T00:00:00.000Z"),
      } }),
      prisma.member.create({ data: {
        chapterId: chapterBId, firstName: "B", lastName: "Member", email: "b-member@example.test",
        company: "B Co", category: "Services", joinDate: new Date("2026-01-01T00:00:00.000Z"),
      } }),
    ]);
    const [profileA, profileB] = await Promise.all([
      prisma.memberProfile.create({ data: {
        memberId: memberA.id,
        displayFirstName: memberA.firstName,
        displayLastName: memberA.lastName,
      } }),
      prisma.memberProfile.create({ data: {
        memberId: memberB.id,
        displayFirstName: memberB.firstName,
        displayLastName: memberB.lastName,
      } }),
    ]);
    const [submissionA, submissionB] = await Promise.all([
      prisma.profileSubmission.create({ data: { memberProfileId: profileA.id, memberId: memberA.id, submittedData: { chapter: "A" } } }),
      prisma.profileSubmission.create({ data: { memberProfileId: profileB.id, memberId: memberB.id, submittedData: { chapter: "B" } } }),
    ]);
    submissionAId = submissionA.id;
    submissionBId = submissionB.id;

    const [superAdmin, chapterAdminA, ltA, inactiveAdmin] = await Promise.all([
      prisma.user.create({ data: {
        email: "sa@example.test", passwordHash: "fixture", role: "SUPER_ADMIN", firstName: "SA", lastName: "Fixture",
      } }),
      prisma.user.create({ data: {
        email: "ca@example.test", passwordHash: "fixture", role: "CHAPTER_ADMIN", chapterId: chapterAId,
        firstName: "CA", lastName: "Fixture",
      } }),
      prisma.user.create({ data: {
        email: "lt@example.test", passwordHash: "fixture", role: "LT_MEMBER", chapterId: chapterAId, memberId: memberA.id,
        firstName: "LT", lastName: "Fixture",
      } }),
      prisma.user.create({ data: {
        email: "inactive@example.test", passwordHash: "fixture", role: "CHAPTER_ADMIN", chapterId: chapterAId,
        firstName: "Inactive", lastName: "Fixture", status: "INACTIVE",
      } }),
    ]);
    superAdminId = superAdmin.id;
    chapterAdminAId = chapterAdminA.id;
    ltAId = ltA.id;
    inactiveAdminId = inactiveAdmin.id;
  });

  afterAll(async () => {
    if (prismaConnected) {
      await prisma.$disconnect();
    }
  });

  it("preserves current SUPER_ADMIN, chapter-admin, and LT own-chapter reads despite stale claims", async () => {
    for (const [userId, staleRole] of [
      [superAdminId, "LT_MEMBER"],
      [chapterAdminAId, "LT_MEMBER"],
      [ltAId, "SUPER_ADMIN"],
    ] as const) {
      session(userId, staleRole);
      expect((await collection(chapterAId)).status).toBe(200);
      expect((await detail(chapterAId, submissionAId)).status).toBe(200);
    }
  });

  it("denies cross-chapter collection/detail and keeps a foreign nested id opaque", async () => {
    session(ltAId, "SUPER_ADMIN");
    expect((await collection(chapterBId)).status).toBe(403);
    expect((await detail(chapterBId, submissionBId)).status).toBe(403);
    expect((await detail(chapterAId, submissionBId)).status).toBe(404);
  });

  it("denies inactive and unauthenticated callers before profile reads", async () => {
    session(inactiveAdminId, "SUPER_ADMIN");
    expect((await collection(chapterAId)).status).toBe(403);
    expect((await detail(chapterAId, submissionAId)).status).toBe(403);

    mockAuth.mockResolvedValue(null);
    expect((await collection(chapterAId)).status).toBe(401);
    expect((await detail(chapterAId, submissionAId)).status).toBe(401);
  });
});
