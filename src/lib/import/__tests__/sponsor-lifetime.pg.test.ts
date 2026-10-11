// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import * as XLSX from "xlsx";

const url = process.env.MON_T3_DATABASE_URL;
if (url) {
  const parsed = new URL(url);
  if (parsed.hostname !== "127.0.0.1" || !["/mon_t3_replay", "/attempt_fixture"].includes(parsed.pathname) || process.env.DATABASE_URL !== url) {
    throw new Error("T3 sponsor tests require the owned loopback mon_t3_replay fixture");
  }
}
const state = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/prisma", () => ({ get prisma() { return state.db; } }));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn().mockResolvedValue({ membersProcessed: 1 }) }));
import { generateSponsorPreview, processSponsorImport } from "../processor";
import { parseLifetimeSponsorships } from "@/lib/ppt/rules/club-tiers";

describe.skipIf(!url)("standalone sponsor lifetime safety on owned PostgreSQL", () => {
  const chapters: string[] = [];
  const users: string[] = [];
  beforeAll(() => { state.db = new PrismaClient({ datasources: { db: { url } } }); });
  afterAll(async () => {
    if (!state.db) return;
    await state.db.chapter.deleteMany({ where: { id: { in: chapters } } });
    await state.db.user.deleteMany({ where: { id: { in: users } } });
    await state.db.$disconnect();
  });
  async function fixture(raw: Prisma.InputJsonValue | typeof Prisma.DbNull) {
    const db = state.db!;
    const nonce = randomUUID();
    const chapter = await db.chapter.create({ data: { name: "Test Sponsor Lifetime", slug: `mon-t3-sponsor-${nonce}` } }); chapters.push(chapter.id);
    const user = await db.user.create({ data: { email: `${nonce}@example.test`, passwordHash: "synthetic-only", firstName: "Test", lastName: "Actor", role: "SUPER_ADMIN" } }); users.push(user.id);
    const member = await db.member.create({ data: { chapterId: chapter.id, firstName: "Test", lastName: "Sponsor", email: `${nonce}-member@example.test`, company: "Test", category: "Test", joinDate: new Date("2020-01-01") } });
    const row = await db.rawActivityData.create({ data: { chapterId: chapter.id, memberId: member.id, reportMonth: "2026-10", reportType: "MONTHLY", attendanceRate: 100, attendanceCount: 4, totalMeetings: 4, referralsGiven: 8, referralsReceived: 2, oneToOnes: 3, weeksInPeriod: 4, ceus: 2, visitorsInvited: 1, tyfcbValue: 100, sponsorships: 0, source: "MANUAL", importedBy: user.id, rawRowData: raw } });
    return { db, chapter, member, user, row };
  }
  function workbook() {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ["Sponsor First Name", "Sponsor Last Name", "Membered First Name", "Membered Last Name", "Application Date", "Total Members Sponsored"],
      ["Test", "Sponsor", "Test", "August", "01/08/2026", 7],
      ["Test", "Sponsor", "Test", "September", "01/09/2026", 7],
      ["Test", "Sponsor", "Test", "October", "01/10/2026", 7],
    ]), "Sponsors");
    return XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  }
  it.each([7, 0, null])("preserves Excel lifetime state %s while importing October count 1", async (lifetime) => {
    const raw = { lifetimeSponsorships: lifetime, palmsBase: { present: 4 }, slipsDraft: { oneToOnes: 3 } };
    const f = await fixture(raw);
    const preview = await generateSponsorPreview({ chapterId: f.chapter.id, reportMonth: "2026-10", sponsorBuffer: workbook() });
    expect(preview.validationWarnings.join(" ")).toMatch(/lifetime.*preserv/i);
    const result = await processSponsorImport({ chapterId: f.chapter.id, reportMonth: "2026-10", userId: f.user.id, sponsorBuffer: workbook() });
    expect(result.success).toBe(true);
    const actual = await f.db.rawActivityData.findUniqueOrThrow({ where: { id: f.row.id } });
    expect(actual).toEqual({ ...f.row, sponsorships: 1 });
    expect(await f.db.rawActivityData.count({ where: { memberId: f.member.id } })).toBe(1);
  });
  it("preserves SQL NULL raw JSON when Excel updates a monthly row", async () => {
    const f = await fixture(Prisma.DbNull);
    const result = await processSponsorImport({ chapterId: f.chapter.id, reportMonth: "2026-10", userId: f.user.id, sponsorBuffer: workbook() });
    expect(result.success).toBe(true);
    const actual = await f.db.rawActivityData.findUniqueOrThrow({ where: { id: f.row.id } });
    expect(actual).toEqual({ ...f.row, sponsorships: 1 });
    const nulls = await f.db.$queryRaw<{ isNull: boolean }[]>`SELECT "rawRowData" IS NULL AS "isNull" FROM "RawActivityData" WHERE id = ${f.row.id}`;
    expect(nulls[0].isNull).toBe(true);
  });
  it("does not populate lifetime for a newly created Excel month", async () => {
    const f = await fixture(Prisma.DbNull);
    await f.db.rawActivityData.delete({ where: { id: f.row.id } });
    const result = await processSponsorImport({ chapterId: f.chapter.id, reportMonth: "2026-10", userId: f.user.id, sponsorBuffer: workbook() });
    expect(result.success).toBe(true);
    const rows = await f.db.rawActivityData.findMany({ where: { memberId: f.member.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].sponsorships).toBe(1);
    expect(rows[0].rawRowData).toEqual({});
  });
  it("preserves a higher HTML lifetime and returns a warning", async () => {
    const f = await fixture({ lifetimeSponsorships: 9, palmsBase: { present: 4 } });
    const html = `<div>SPONSOR REPORT</div><table id="__bookmark_1"><tr id="__TOC_1"><td>Test Sponsor</td><td>7</td></tr><tr><td></td><td></td><td></td><td>Test Recruit</td><td>Test</td><td>Test</td><td>01/10/2026</td></tr></table>`;
    const result = await processSponsorImport({ chapterId: f.chapter.id, reportMonth: "2026-10", userId: f.user.id, sponsorBuffer: new TextEncoder().encode(html).buffer });
    expect(result.success).toBe(true);
    expect(result.warnings?.join(" ")).toMatch(/lower.*stored/i);
    const actual = await f.db.rawActivityData.findUniqueOrThrow({ where: { id: f.row.id } });
    expect(actual).toEqual({ ...f.row, sponsorships: 1 });
  });
  it.each([
    ["club-recognized array", [9]],
    ["empty array", []],
    ["object", { count: 9 }],
    ["malformed string", "unknown"],
    ["blank string", " "],
    ["boolean", true],
    ["negative number", -1],
    ["fractional number", 1.5],
  ] as const)("preserves unexpected HTML lifetime %s while updating monthly sponsorships", async (_name, lifetime) => {
    const raw = { lifetimeSponsorships: lifetime, palmsBase: { present: 4 }, slipsDraft: { oneToOnes: 3 } } as Prisma.InputJsonObject;
    const f = await fixture(raw);
    if (_name === "club-recognized array") expect(parseLifetimeSponsorships(lifetime)).toBe(9);
    const html = `<div>SPONSOR REPORT</div><table id="__bookmark_1"><tr id="__TOC_1"><td>Test Sponsor</td><td>7</td></tr><tr><td></td><td></td><td></td><td>Test Recruit</td><td>Test</td><td>Test</td><td>01/10/2026</td></tr></table>`;
    const result = await processSponsorImport({ chapterId: f.chapter.id, reportMonth: "2026-10", userId: f.user.id, sponsorBuffer: new TextEncoder().encode(html).buffer });
    const actual = await f.db.rawActivityData.findUniqueOrThrow({ where: { id: f.row.id } });
    expect(actual).toEqual({ ...f.row, sponsorships: 1 });
    expect(result.success).toBe(true);
    expect(result.warnings?.join(" ")).toMatch(/unexpected.*preserv/i);
  });
  it.each([3, null])("accepts an authoritative HTML total 7 when the existing lifetime is %s", async (lifetime) => {
    const f = await fixture({ lifetimeSponsorships: lifetime, palmsBase: { present: 4 } });
    const html = `<div>SPONSOR REPORT</div><table id="__bookmark_1"><tr id="__TOC_1"><td>Test Sponsor</td><td>7</td></tr><tr><td></td><td></td><td></td><td>Test Recruit</td><td>Test</td><td>Test</td><td>01/10/2026</td></tr></table>`;
    const result = await processSponsorImport({ chapterId: f.chapter.id, reportMonth: "2026-10", userId: f.user.id, sponsorBuffer: new TextEncoder().encode(html).buffer });
    expect(result.success).toBe(true);
    const actual = await f.db.rawActivityData.findUniqueOrThrow({ where: { id: f.row.id } });
    expect(actual).toEqual({ ...f.row, sponsorships: 1, rawRowData: { lifetimeSponsorships: 7, palmsBase: { present: 4 } } });
  });
  it("preserves a concurrent higher lifetime written after the HTML import reads the row", async () => {
    const f = await fixture({ lifetimeSponsorships: 3 });
    let injected = false;
    f.db.$use(async (params, next) => {
      if (!injected && params.model === "RawActivityData" && params.args?.where?.id === f.row.id &&
          params.args?.data?.rawRowData?.lifetimeSponsorships === 7) {
        injected = true;
        await f.db.rawActivityData.update({ where: { id: f.row.id }, data: { rawRowData: { lifetimeSponsorships: 9 } } });
      }
      return next(params);
    });
    const html = `<div>SPONSOR REPORT</div><table id="__bookmark_1"><tr id="__TOC_1"><td>Test Sponsor</td><td>7</td></tr><tr><td></td><td></td><td></td><td>Test Recruit</td><td>Test</td><td>Test</td><td>01/10/2026</td></tr></table>`;
    const result = await processSponsorImport({ chapterId: f.chapter.id, reportMonth: "2026-10", userId: f.user.id, sponsorBuffer: new TextEncoder().encode(html).buffer });
    const actual = await f.db.rawActivityData.findUniqueOrThrow({ where: { id: f.row.id } });
    expect(injected).toBe(true);
    expect(actual.rawRowData).toEqual({ lifetimeSponsorships: 9 });
    expect(result.warnings?.join(" ")).toMatch(/changed.*preserv/i);
  });
});
