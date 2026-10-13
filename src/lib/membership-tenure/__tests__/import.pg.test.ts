// @vitest-environment node
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { importMembershipTenure, TenureImportConflict, tenureImportBodySchema } from "../import";

const mocks = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: new PrismaClient({ datasources: { db: { url: process.env.TENURE_TEST_DATABASE_URL } } }) };
});
import { POST } from "@/app/api/chapters/[chapterId]/members/membership-tenure/route";
import { prisma as routeDb } from "@/lib/prisma";

const url = process.env.TENURE_TEST_DATABASE_URL;
if (url && (!/^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/h_tenure_scratch(?:\?|$)/.test(url))) {
  throw new Error("Tenure tests require the isolated loopback h_tenure_scratch database");
}
describe.skipIf(!url)("real PostgreSQL tenure import", () => {
  const db = new PrismaClient({ datasources: { db: { url } } });
  const chapterId = "h-tenure-chapter", otherId = "h-tenure-other";
  const member = (id: string, firstName: string, lastName = "Tenure", overrides = {}) => ({
    id, chapterId, firstName, lastName, email: `${id}@example.invalid`,
    company: "Test Company", category: "Test Category", joinDate: new Date("2026-01-01Z"), ...overrides,
  });
  const rows = [
    { firstName: "Test Alpha", lastName: "Tenure", cumulativeLength: "5 years (5 months)", sourceLine: 2 },
    { firstName: "Test Small", lastName: "Tenure", cumulativeLength: "11 months", sourceLine: 3 },
    { firstName: "test Alpha", lastName: "Tenure", cumulativeLength: "1 year", sourceLine: 4 },
    { firstName: "Test Duplicate", lastName: "Tenure", cumulativeLength: "1 year", sourceLine: 5 },
    { firstName: "Test Dropped", lastName: "Tenure", cumulativeLength: "1 year", sourceLine: 6 },
    { firstName: "Test Foreign", lastName: "Tenure", cumulativeLength: "1 year", sourceLine: 7 },
    { firstName: "Test Bad", lastName: "Tenure", cumulativeLength: "unparseable", sourceLine: 8 },
  ];
  beforeAll(async () => {
    // This suite's guarded URL permits only its local synthetic scratch database.
    await db.user.deleteMany({ where: { id: { in: ["h-admin", "h-other-admin", "h-lt", "h-super", "h-inactive-admin"] } } });
    await db.chapter.deleteMany({ where: { id: { in: [chapterId, otherId] } } });
    await db.chapter.createMany({ data: [
      { id: chapterId, name: "Test H Tenure", slug: "test-h-tenure" },
      { id: otherId, name: "Test H Other", slug: "test-h-other" },
    ] });
    await db.member.createMany({ data: [
      member("h-alpha", " Test Alpha ", "Tenure", { bniTotalMonths: 12 }),
      member("h-small", "Test Small"), member("h-dup1", "Test Duplicate"), member("h-dup2", "Test Duplicate"),
      member("h-dropped", "Test Dropped", "Tenure", { status: "INACTIVE" }),
      member("h-foreign", "Test Foreign", "Tenure", { chapterId: otherId }), member("h-bad", "Test Bad"),
    ] });
    await db.user.createMany({ data: [
      { id: "h-admin", email: "h-admin@example.invalid", firstName: "Test", lastName: "Admin", passwordHash: "synthetic-unused", role: "CHAPTER_ADMIN", chapterId },
      { id: "h-other-admin", email: "h-other@example.invalid", firstName: "Test", lastName: "Other", passwordHash: "synthetic-unused", role: "CHAPTER_ADMIN", chapterId: otherId },
      { id: "h-lt", email: "h-lt@example.invalid", firstName: "Test", lastName: "LT", passwordHash: "synthetic-unused", role: "LT_MEMBER", chapterId },
      { id: "h-super", email: "h-super@example.invalid", firstName: "Test", lastName: "Super", passwordHash: "synthetic-unused", role: "SUPER_ADMIN" },
      { id: "h-inactive-admin", email: "h-inactive@example.invalid", firstName: "Test", lastName: "Inactive", passwordHash: "synthetic-unused", role: "CHAPTER_ADMIN", status: "INACTIVE", chapterId },
    ] });
  });
  afterAll(async () => { await db.$disconnect(); await routeDb.$disconnect(); });

  it("dryRun does not write; apply writes only unique active exact chapter matches", async () => {
    const before = await db.member.findMany({ orderBy: { id: "asc" } });
    const dry = await importMembershipTenure(db, chapterId, { mode: "dryRun", rows });
    expect(dry.manifest.map(r => r.status)).toEqual(["matched", "matched", "unmatched", "ambiguous", "unmatched", "unmatched", "refused"]);
    expect(await db.member.findMany({ orderBy: { id: "asc" } })).toEqual(before);
    const body = tenureImportBodySchema.parse({ mode: "apply", rows, reviewedManifest: dry.manifest });
    const applied = await importMembershipTenure(db, chapterId, body);
    expect(applied.appliedCount).toBe(2);
    expect(applied.undo).toEqual(expect.arrayContaining([expect.objectContaining({ memberId: "h-alpha", previousBniTotalMonths: 12, importedMonths: 65 })]));
    const after = await db.member.findMany({ orderBy: { id: "asc" } });
    expect(after.find(m => m.id === "h-alpha")?.bniTotalMonths).toBe(65);
    expect(after.find(m => m.id === "h-small")?.bniTotalMonths).toBe(11);
    expect(after.filter(m => !["h-alpha", "h-small"].includes(m.id))).toEqual(before.filter(m => !["h-alpha", "h-small"].includes(m.id)));
  });

  it("aborts reviewed value drift and a new ambiguous match without writes", async () => {
    const dry = await importMembershipTenure(db, chapterId, { mode: "dryRun", rows });
    await db.member.update({ where: { id: "h-alpha" }, data: { bniTotalMonths: 72 } });
    await expect(importMembershipTenure(db, chapterId, { mode: "apply", rows, reviewedManifest: dry.manifest })).rejects.toBeInstanceOf(TenureImportConflict);
    const fresh = await importMembershipTenure(db, chapterId, { mode: "dryRun", rows });
    await db.member.create({ data: member("h-new-duplicate", "Test Alpha") });
    await expect(importMembershipTenure(db, chapterId, { mode: "apply", rows, reviewedManifest: fresh.manifest })).rejects.toBeInstanceOf(TenureImportConflict);
    expect((await db.member.findUniqueOrThrow({ where: { id: "h-alpha" } })).bniTotalMonths).toBe(72);
    await db.member.delete({ where: { id: "h-new-duplicate" } });
  });

  it("rolls back earlier writes if the next update conflicts", async () => {
    const dry = await importMembershipTenure(db, chapterId, { mode: "dryRun", rows });
    await db.$executeRawUnsafe(`CREATE FUNCTION h_test_refuse_small() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id = 'h-small' THEN RETURN NULL; END IF; RETURN NEW; END $$`);
    await db.$executeRawUnsafe(`CREATE TRIGGER h_test_refuse_small BEFORE UPDATE ON "Member" FOR EACH ROW EXECUTE FUNCTION h_test_refuse_small()`);
    try {
      await expect(importMembershipTenure(db, chapterId, { mode: "apply", rows, reviewedManifest: dry.manifest })).rejects.toBeInstanceOf(TenureImportConflict);
      expect((await db.member.findUniqueOrThrow({ where: { id: "h-alpha" } })).bniTotalMonths).toBe(72);
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER h_test_refuse_small ON "Member"');
      await db.$executeRawUnsafe('DROP FUNCTION h_test_refuse_small()');
    }
  });

  it("supports guarded undo, restoring originals and refusing newer edits", async () => {
    const dry = await importMembershipTenure(db, chapterId, { mode: "dryRun", rows });
    const applied = await importMembershipTenure(db, chapterId, { mode: "apply", rows, reviewedManifest: dry.manifest });
    const undo = () => db.$transaction(async tx => {
      for (const receipt of applied.undo) {
        const result = await tx.member.updateMany({ where: {
          id: receipt.memberId, chapterId, status: "ACTIVE", bniTotalMonths: receipt.importedMonths,
          updatedAt: new Date(receipt.appliedUpdatedAt),
        }, data: { bniTotalMonths: receipt.previousBniTotalMonths } });
        if (result.count !== 1) throw new TenureImportConflict("UNDO refused drift");
      }
    });
    await undo();
    expect((await db.member.findUniqueOrThrow({ where: { id: "h-alpha" } })).bniTotalMonths).toBe(72);
    await expect(undo()).rejects.toBeInstanceOf(TenureImportConflict);
  });

  it("enforces real live admin and chapter authorization for HTTP handler", async () => {
    const req = () => new NextRequest("http://localhost/api/chapters/h-tenure-chapter/members/membership-tenure", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "dryRun", rows }),
    });
    for (const [userId, status] of [["h-admin", 200], ["h-super", 200], ["h-other-admin", 403], ["h-lt", 403], ["h-inactive-admin", 403]] as const) {
      mocks.auth.mockResolvedValue({ user: { id: userId, role: "SUPER_ADMIN" } }); // stale session role must not grant authority
      expect((await POST(req(), { params: Promise.resolve({ chapterId }) })).status).toBe(status);
    }
  });

  it.each(["dryRun", "apply"])("denies foreign primary admin despite real supporting grant in %s", async mode => {
    await db.userChapterAccess.upsert({ where: { userId_chapterId: { userId: "h-other-admin", chapterId } },
      create: { userId: "h-other-admin", chapterId }, update: {} });
    const duplicateRows = [rows[0]];
    const dry = await importMembershipTenure(db, chapterId, { mode: "dryRun", rows: duplicateRows });
    const before = await db.member.findMany({ orderBy: { id: "asc" }, select: { id: true, bniTotalMonths: true, updatedAt: true } });
    const request = () => new NextRequest("http://localhost/api/chapters/h-tenure-chapter/members/membership-tenure", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, rows: duplicateRows, ...(mode === "apply" ? { reviewedManifest: dry.manifest } : {}) }),
    });
    try {
      mocks.auth.mockResolvedValue({ user: { id: "h-other-admin", role: "SUPER_ADMIN", chapterId } });
      expect((await POST(request(), { params: Promise.resolve({ chapterId }) })).status).toBe(403);
      expect(await db.member.findMany({ orderBy: { id: "asc" }, select: { id: true, bniTotalMonths: true, updatedAt: true } })).toEqual(before);
      mocks.auth.mockResolvedValue({ user: { id: "h-super", role: "LT_MEMBER", chapterId: otherId } });
      expect((await POST(request(), { params: Promise.resolve({ chapterId }) })).status).toBe(200);
    } finally {
      await db.userChapterAccess.delete({ where: { userId_chapterId: { userId: "h-other-admin", chapterId } } });
      // Restore tenure through the same normal importer, retaining truthful audit timestamp differences.
      if (mode === "apply") {
        const restoreRows = [{ ...rows[0], cumulativeLength: `${before.find(m => m.id === "h-alpha")!.bniTotalMonths!} months` }];
        mocks.auth.mockResolvedValue({ user: { id: "h-admin" } });
        const req = (body: unknown) => new NextRequest("http://localhost/api/chapters/h-tenure-chapter/members/membership-tenure", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        const context = { params: Promise.resolve({ chapterId }) };
        const restoreDry = await POST(req({ mode: "dryRun", rows: restoreRows }), context);
        expect(restoreDry.status).toBe(200);
        const manifest = (await restoreDry.json()).manifest;
        expect((await POST(req({ mode: "apply", rows: restoreRows, reviewedManifest: manifest }), context)).status).toBe(200);
        expect((await db.member.findUniqueOrThrow({ where: { id: "h-alpha" } })).bniTotalMonths).toBe(before.find(m => m.id === "h-alpha")!.bniTotalMonths);
      }
    }
  });

  it.each(["malformed", "2147483648 months"])("HTTP apply skips both unique target rows with invalid duplicate duration %s", async bad => {
    mocks.auth.mockResolvedValue({ user: { id: "h-admin" } });
    const duplicateRows = [{ ...rows[0], cumulativeLength: "2 years" }, { ...rows[0], cumulativeLength: bad, sourceLine: 9 }];
    const request = (body: unknown) => new NextRequest("http://localhost/api/chapters/h-tenure-chapter/members/membership-tenure", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const context = { params: Promise.resolve({ chapterId }) };
    const before = await db.member.findMany({ orderBy: { id: "asc" }, select: { id: true, bniTotalMonths: true, updatedAt: true } });
    const dryResponse = await POST(request({ mode: "dryRun", rows: duplicateRows }), context);
    expect(dryResponse.status).toBe(200);
    const dry = await dryResponse.json();
    expect(dry.manifest.map((r: { status: string }) => r.status)).toEqual(["duplicate", "duplicate"]);
    expect(dry.manifest[1].reason).toContain(bad === "malformed" ? "Malformed cumulative length" : "Cumulative length exceeds PostgreSQL Int range");
    const applyResponse = await POST(request({ mode: "apply", rows: duplicateRows, reviewedManifest: dry.manifest }), context);
    expect(applyResponse.status).toBe(200);
    expect(await applyResponse.json()).toMatchObject({ appliedCount: 0, undo: [] });
    expect(await db.member.findMany({ orderBy: { id: "asc" }, select: { id: true, bniTotalMonths: true, updatedAt: true } })).toEqual(before);
  });

  it("production-schema Prisma 5.22 client reads and writes with the new column present", async () => {
    const require = createRequire(import.meta.url);
    const Old = require(resolve("artifacts/ppt-tuesday-20261013/daytime/H/scratch/node_modules/old-client")).PrismaClient;
    const old = new Old({ datasources: { db: { url } } });
    try {
      const read = await old.member.findUniqueOrThrow({ where: { id: "h-alpha" } });
      expect(read).not.toHaveProperty("bniTotalMonths");
      await old.member.update({ where: { id: "h-alpha" }, data: { company: "Test Legacy Write" } });
      expect((await db.member.findUniqueOrThrow({ where: { id: "h-alpha" } })).bniTotalMonths).toBe(72);
      await old.member.create({ data: member("h-old-client-insert", "Test Legacy") });
      expect((await db.member.findUniqueOrThrow({ where: { id: "h-old-client-insert" } })).bniTotalMonths).toBeNull();
    } finally { await old.$disconnect(); }
  });

  it("runs actual HTTP dryRun/apply and allows only one concurrent reviewed apply", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "h-admin" } });
    const request = (body: unknown) => new NextRequest("http://localhost/api/chapters/h-tenure-chapter/members/membership-tenure", {
      method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
    });
    const context = { params: Promise.resolve({ chapterId }) };
    const dryResponse = await POST(request({ mode: "dryRun", rows }), context);
    expect(dryResponse.status).toBe(200);
    const dry = await dryResponse.json();
    const body = { mode: "apply" as const, rows, reviewedManifest: dry.manifest };
    const responses = await Promise.all([POST(request(body), context), POST(request(body), context)]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    const applied = await responses.find(r => r.status === 200)!.json();
    expect(applied.appliedCount).toBe(2);
    expect((await db.member.findUniqueOrThrow({ where: { id: "h-alpha" } })).bniTotalMonths).toBe(65);
    if (process.env.TENURE_EXPORT_PROOF === "1") {
      writeFileSync("artifacts/ppt-tuesday-20261013/daytime/H/scratch/http-apply-receipt.json", JSON.stringify(applied, null, 2));
    }
  });
});
