// @vitest-environment node
import { randomUUID } from "node:crypto";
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
    firstName: "Fixture", lastName: "Member", email, company: "Fixture Co",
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

    const profile = await prisma.memberProfile.create({ data: { memberId: protectedMember.id } });
    ids.profile = profile.id;
    await prisma.profileDraft.create({ data: { memberId: protectedMember.id, draftData: { retained: true } } });
    await prisma.profileSubmission.create({ data: { memberId: protectedMember.id, memberProfileId: profile.id, submittedData: { retained: true } } });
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

  it("returns 409 for a protected member delete and retains the member plus profile, draft, submission, and history rows", async () => {
    session(ids.ca, "LT_MEMBER");
    const before = await Promise.all([
      prisma.member.count({ where: { id: ids.protectedMember } }),
      prisma.memberProfile.count({ where: { memberId: ids.protectedMember } }),
      prisma.profileDraft.count({ where: { memberId: ids.protectedMember } }),
      prisma.profileSubmission.count({ where: { memberId: ids.protectedMember } }),
      prisma.profileSnapshot.count({ where: { memberId: ids.protectedMember } }),
    ]);
    const response = await DELETE(memberRequest("DELETE", ids.chapter, ids.protectedMember), memberParams(ids.chapter, ids.protectedMember));
    expect(response.status).toBe(409);
    const after = await Promise.all([
      prisma.member.count({ where: { id: ids.protectedMember } }),
      prisma.memberProfile.count({ where: { memberId: ids.protectedMember } }),
      prisma.profileDraft.count({ where: { memberId: ids.protectedMember } }),
      prisma.profileSubmission.count({ where: { memberId: ids.protectedMember } }),
      prisma.profileSnapshot.count({ where: { memberId: ids.protectedMember } }),
    ]);
    expect(after).toEqual(before);
    expect((await prisma.member.findUniqueOrThrow({ where: { id: ids.protectedMember } })).status).toBe("ACTIVE");
  });
});
