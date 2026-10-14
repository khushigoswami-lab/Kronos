// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth } = vi.hoisted(() => ({ mockAuth: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));

import { prisma } from "@/lib/prisma";
import { POST } from "../route";
import { DELETE, PUT } from "../[id]/route";
import { PUT as putConnections } from "../[id]/connections/route";

const databaseUrl = process.env.BNI_MEMBER_MUTATION_TEST_DATABASE_URL;
if (databaseUrl) {
  const target = new URL(databaseUrl);
  if (target.hostname !== "127.0.0.1" || target.pathname !== "/bni_member_mutation_review" || process.env.DATABASE_URL !== databaseUrl) {
    throw new Error("Member mutation tests require an explicit owned loopback datasource");
  }
}

const describePg = databaseUrl ? describe : describe.skip;
const stamp = randomUUID();
const ids = {
  chapter: "", foreignChapter: "", ca: "", lt: "", revoked: "",
  member: "", foreignMember: "", protectedMember: "", target: "", profile: "",
};

function memberInput(email: string) {
  return {
    firstName: "Fixture", lastName: email.split("@")[0], email, company: "Fixture Co",
    category: "Fixture Category", joinDate: new Date("2026-01-02T00:00:00.000Z"),
  };
}
function session(userId: string, staleRole = "SUPER_ADMIN") {
  mockAuth.mockResolvedValue({ user: { id: userId, role: staleRole } });
}
function collectionParams(chapterId: string) {
  return { params: Promise.resolve({ chapterId }) };
}
function memberParams(chapterId: string, id: string) {
  return { params: Promise.resolve({ chapterId, id }) };
}
function memberRequest(method: "POST" | "PUT" | "DELETE", chapterId: string, id: string | undefined, body?: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/members${id ? `/${id}` : ""}`, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
}
function connectionRequest(chapterId: string, id: string, connectedMemberIds: string[]) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/members/${id}/connections`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ connectedMemberIds }),
  });
}
function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
function immutableMemberFields(member: object) {
  return Object.fromEntries(
    Object.entries(member).filter(([key]) => !["status", "droppedAt", "updatedAt"].includes(key)),
  );
}

describePg.sequential("member write routes against an owned PostgreSQL preservation fixture", () => {
  beforeAll(async () => {
    const chapter = await prisma.chapter.create({ data: { name: `Member guard ${stamp}`, slug: `member-guard-${stamp}` } });
    const foreignChapter = await prisma.chapter.create({ data: { name: `Foreign guard ${stamp}`, slug: `foreign-guard-${stamp}` } });
    ids.chapter = chapter.id;
    ids.foreignChapter = foreignChapter.id;

    const [ca, lt, revoked] = await Promise.all([
      prisma.user.create({ data: { email: `ca-${stamp}@fixture.invalid`, passwordHash: "fixture", firstName: "Current", lastName: "Admin", role: "CHAPTER_ADMIN", chapterId: chapter.id } }),
      prisma.user.create({ data: { email: `lt-${stamp}@fixture.invalid`, passwordHash: "fixture", firstName: "Denied", lastName: "Lt", role: "LT_MEMBER", chapterId: chapter.id } }),
      prisma.user.create({ data: { email: `revoked-${stamp}@fixture.invalid`, passwordHash: "fixture", firstName: "Revoked", lastName: "Admin", role: "CHAPTER_ADMIN", chapterId: chapter.id, status: "INACTIVE" } }),
    ]);
    ids.ca = ca.id; ids.lt = lt.id; ids.revoked = revoked.id;

    const [member, foreignMember, protectedMember, target] = await Promise.all([
      prisma.member.create({ data: { chapterId: chapter.id, ...memberInput(`member-${stamp}@fixture.invalid`) } }),
      prisma.member.create({ data: { chapterId: foreignChapter.id, ...memberInput(`foreign-${stamp}@fixture.invalid`) } }),
      prisma.member.create({ data: { chapterId: chapter.id, ...memberInput(`protected-${stamp}@fixture.invalid`) } }),
      prisma.member.create({ data: { chapterId: chapter.id, ...memberInput(`target-${stamp}@fixture.invalid`) } }),
    ]);
    ids.member = member.id; ids.foreignMember = foreignMember.id; ids.protectedMember = protectedMember.id; ids.target = target.id;

    const profile = await prisma.memberProfile.create({ data: {
      memberId: protectedMember.id,
      memberPhotoUrl: "https://fixture.invalid/member-photo.png",
      companyLogoUrl: "https://fixture.invalid/company-logo.png",
      productServiceVideo: "https://fixture.invalid/profile-video.mp4",
      productPhotos: ["https://fixture.invalid/product-photo.png"],
    } });
    ids.profile = profile.id;
    await prisma.profileDraft.create({ data: { memberId: protectedMember.id, draftData: { retained: true } } });
    await prisma.profileSubmission.create({ data: {
      memberId: protectedMember.id, memberProfileId: profile.id, submittedData: { retained: true },
      status: "APPROVED", reviewedBy: ca.id, reviewedAt: new Date("2026-10-03T00:00:00.000Z"),
    } });
    await prisma.profileSnapshot.create({ data: { memberId: protectedMember.id, chapterId: chapter.id, snapshotJson: { retained: true }, source: "member-route-owned-fixture" } });
    await prisma.memberConnection.create({ data: { fromMemberId: member.id, toMemberId: target.id } });
    await prisma.chapter.update({ where: { id: chapter.id }, data: { profilePreservationRequired: true } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("uses current DB authority: a stale-role CA can create in its explicit own chapter", async () => {
    session(ids.ca, "LT_MEMBER");
    const response = await POST(
      memberRequest("POST", ids.chapter, undefined, memberInput(`created-${stamp}@fixture.invalid`)),
      collectionParams(ids.chapter),
    );
    expect(response.status).toBe(201);
    expect(await prisma.member.count({ where: { chapterId: ids.chapter, email: `created-${stamp}@fixture.invalid` } })).toBe(1);
  });

  it("rejects a live LT user with a stale admin session claim before creating", async () => {
    session(ids.lt, "CHAPTER_ADMIN");
    const email = `lt-denied-${stamp}@fixture.invalid`;
    const response = await POST(memberRequest("POST", ids.chapter, undefined, memberInput(email)), collectionParams(ids.chapter));
    expect(response.status).toBe(403);
    expect(await prisma.member.count({ where: { chapterId: ids.chapter, email } })).toBe(0);
  });

  it("still rejects a genuinely duplicate fixture identity with a different email", async () => {
    session(ids.ca, "LT_MEMBER");
    const existing = await prisma.member.findUniqueOrThrow({ where: { id: ids.member } });
    const email = `duplicate-${stamp}@fixture.invalid`;
    const response = await POST(memberRequest("POST", ids.chapter, undefined, {
      ...memberInput(email), firstName: existing.firstName, lastName: existing.lastName,
    }), collectionParams(ids.chapter));
    expect(response.status).toBe(409);
    expect(await prisma.member.count({ where: { chapterId: ids.chapter, email } })).toBe(0);
  });

  it("rejects a revoked CA from an old super-admin session before creating", async () => {
    session(ids.revoked, "SUPER_ADMIN");
    const email = `revoked-denied-${stamp}@fixture.invalid`;
    const response = await POST(memberRequest("POST", ids.chapter, undefined, memberInput(email)), collectionParams(ids.chapter));
    expect(response.status).toBe(403);
    expect(await prisma.member.count({ where: { chapterId: ids.chapter, email } })).toBe(0);
  });

  it("updates only the current CA's explicit chapter member and returns 404 for a foreign member", async () => {
    session(ids.ca, "LT_MEMBER");
    const updated = await PUT(memberRequest("PUT", ids.chapter, ids.member, { company: "Updated Fixture" }), memberParams(ids.chapter, ids.member));
    expect(updated.status).toBe(200);
    expect((await prisma.member.findUniqueOrThrow({ where: { id: ids.member } })).company).toBe("Updated Fixture");

    const foreignBefore = await prisma.member.findUniqueOrThrow({ where: { id: ids.foreignMember } });
    const foreign = await PUT(memberRequest("PUT", ids.chapter, ids.foreignMember, { company: "Should Not Write" }), memberParams(ids.chapter, ids.foreignMember));
    expect(foreign.status).toBe(404);
    expect((await prisma.member.findUniqueOrThrow({ where: { id: ids.foreignMember } })).company).toBe(foreignBefore.company);
  });

  it("replaces only owned same-chapter connections through chapter.manage", async () => {
    session(ids.ca, "LT_MEMBER");
    const response = await putConnections(connectionRequest(ids.chapter, ids.member, []), memberParams(ids.chapter, ids.member));
    expect(response.status).toBe(200);
    expect(await prisma.memberConnection.count({ where: { fromMemberId: ids.member } })).toBe(0);
  });

  it("leaves member and connection state unchanged when a current LT or revoked CA attempts PUT, DELETE, or connection replacement", async () => {
    const before = await Promise.all([
      prisma.member.findUniqueOrThrow({ where: { id: ids.member } }),
      prisma.memberConnection.count({ where: { fromMemberId: ids.member } }),
    ]);

    session(ids.lt, "CHAPTER_ADMIN");
    expect((await PUT(memberRequest("PUT", ids.chapter, ids.member, { company: "LT Must Not Write" }), memberParams(ids.chapter, ids.member))).status).toBe(403);
    expect((await putConnections(connectionRequest(ids.chapter, ids.member, [ids.target]), memberParams(ids.chapter, ids.member))).status).toBe(403);
    expect((await DELETE(memberRequest("DELETE", ids.chapter, ids.member), memberParams(ids.chapter, ids.member))).status).toBe(403);

    session(ids.revoked, "SUPER_ADMIN");
    expect((await DELETE(memberRequest("DELETE", ids.chapter, ids.member), memberParams(ids.chapter, ids.member))).status).toBe(403);

    const after = await Promise.all([
      prisma.member.findUniqueOrThrow({ where: { id: ids.member } }),
      prisma.memberConnection.count({ where: { fromMemberId: ids.member } }),
    ]);
    expect(after).toEqual(before);
  });

  it("soft-inactivates a protected member while retaining prior profile history and adding only the bridge audit snapshots", async () => {
    session(ids.ca, "LT_MEMBER");
    const beforeMember = await prisma.member.findUniqueOrThrow({ where: { id: ids.protectedMember } });
    const beforeSnapshots = await prisma.profileSnapshot.findMany({
      where: { memberId: ids.protectedMember }, orderBy: { id: "asc" },
    });
    const before = {
      profile: digest(await prisma.memberProfile.findUniqueOrThrow({ where: { memberId: ids.protectedMember } })),
      draft: digest(await prisma.profileDraft.findUniqueOrThrow({ where: { memberId: ids.protectedMember } })),
      submissions: digest(await prisma.profileSubmission.findMany({ where: { memberId: ids.protectedMember }, orderBy: { id: "asc" } })),
    };
    const response = await DELETE(memberRequest("DELETE", ids.chapter, ids.protectedMember), memberParams(ids.chapter, ids.protectedMember));
    expect(response.status).toBe(200);
    const afterMember = await prisma.member.findUniqueOrThrow({ where: { id: ids.protectedMember } });
    const afterSnapshots = await prisma.profileSnapshot.findMany({
      where: { memberId: ids.protectedMember }, orderBy: { id: "asc" },
    });
    const after = {
      profile: digest(await prisma.memberProfile.findUniqueOrThrow({ where: { memberId: ids.protectedMember } })),
      draft: digest(await prisma.profileDraft.findUniqueOrThrow({ where: { memberId: ids.protectedMember } })),
      submissions: digest(await prisma.profileSubmission.findMany({ where: { memberId: ids.protectedMember }, orderBy: { id: "asc" } })),
    };
    expect(after).toEqual(before);
    for (const retained of beforeSnapshots) {
      const matching = afterSnapshots.find((candidate) => candidate.id === retained.id);
      expect(matching).toBeDefined();
      expect(matching && digest(matching)).toBe(digest(retained));
    }
    const bridgeSnapshots = afterSnapshots.filter((candidate) => !beforeSnapshots.some((retained) => retained.id === candidate.id));
    expect(bridgeSnapshots).toHaveLength(2);
    expect(bridgeSnapshots.map((candidate) => candidate.source).sort()).toEqual([
      "preservation_bridge_v1:Member:UPDATE:new",
      "preservation_bridge_v1:Member:UPDATE:old",
    ]);
    const oldRecord = bridgeSnapshots.find((candidate) => candidate.source.endsWith(":old"))?.snapshotJson as Record<string, unknown>;
    const newRecord = bridgeSnapshots.find((candidate) => candidate.source.endsWith(":new"))?.snapshotJson as Record<string, unknown>;
    expect(oldRecord).toMatchObject({ id: ids.protectedMember, chapterId: ids.chapter, status: "ACTIVE" });
    expect(newRecord).toMatchObject({ id: ids.protectedMember, chapterId: ids.chapter, status: "INACTIVE" });
    expect(newRecord.droppedAt).toBeTruthy();
    expect(afterMember).toMatchObject({ id: beforeMember.id, status: "INACTIVE" });
    expect(afterMember.droppedAt).toBeInstanceOf(Date);
    expect(immutableMemberFields(afterMember)).toEqual(immutableMemberFields(beforeMember));
  });
});
