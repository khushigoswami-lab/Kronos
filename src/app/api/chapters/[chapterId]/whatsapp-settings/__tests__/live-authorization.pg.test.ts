// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/lib/auth-utils";
const url = process.env.BNI_GUARD_TEST_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, session: null as { user: { id: string; role: string; chapterId: string | null } } | null }));
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_GUARD_TEST_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } }); return { prisma: state.db }; });
vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));
import { GET, PATCH } from "../route";
const db = () => state.db!;
const suite = url ? describe : describe.skip;
let chapterId: string, foreignChapterId: string;
let admin: NonNullable<typeof state.session>, operator: NonNullable<typeof state.session>, plain: NonNullable<typeof state.session>, revoked: NonNullable<typeof state.session>;
const params = (id = chapterId) => ({ params: Promise.resolve({ chapterId: id }) });
const request = (method: string, body = { clear: true }) => new NextRequest("https://fixture.invalid/whatsapp-settings", { method, ...(method === "GET" ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
suite.sequential("WhatsApp credential settings use live administrator capabilities", () => {
  beforeAll(async () => {
    const parsed = new URL(url!); if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55601" || parsed.pathname !== "/bni_o_callers_review") throw new Error("Exact owned fixture required");
    const suffix = randomUUID();
    chapterId = (await db().chapter.create({ data: { name: "WhatsApp guard fixture", slug: `whatsapp-guard-${suffix}`, whatsappPhoneNumberId: "synthetic-phone", whatsappTokenCiphertext: "synthetic-ciphertext", whatsappTokenIv: "synthetic-iv" } })).id;
    foreignChapterId = (await db().chapter.create({ data: { name: "Foreign WhatsApp fixture", slug: `whatsapp-foreign-${suffix}` } })).id;
    const passwordHash = await hashPassword("normal-owned-fixture-password-123");
    async function account(label: string, role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER", status: "ACTIVE" | "INACTIVE" = "ACTIVE") { const user = await db().user.create({ data: { email: `whatsapp-${label}-${suffix}@fixture.invalid`, firstName: "Fixture", lastName: label, passwordHash, role, status, chapterId: role === "SUPER_ADMIN" ? null : chapterId } }); return { user: { id: user.id, role, chapterId: user.chapterId } }; }
    admin = await account("admin", "SUPER_ADMIN"); operator = await account("operator", "CHAPTER_ADMIN"); plain = await account("plain", "LT_MEMBER"); revoked = await account("revoked", "SUPER_ADMIN", "INACTIVE");
  });
  afterAll(async () => { await db().$disconnect(); });
  it.each([{ method: "GET", handler: GET }, { method: "PATCH", handler: PATCH }])("$method denies anonymous, same-chapter LT and revoked admin with no credential change", async ({ method, handler }) => {
    for (const actor of [null, plain, revoked]) {
      state.session = actor;
      const before = await db().chapter.findUniqueOrThrow({ where: { id: chapterId } });
      expect((await handler(request(method), params())).status).toBe(actor ? 403 : 401);
      expect(await db().chapter.findUniqueOrThrow({ where: { id: chapterId } })).toEqual(before);
    }
  });
  it.each([{ method: "GET", handler: GET }, { method: "PATCH", handler: PATCH }])("$method denies foreign chapter for current CA", async ({ method, handler }) => { state.session = operator; expect((await handler(request(method), params(foreignChapterId))).status).toBe(403); });
  it("current explicit SA/CA reads retain the masked shape and never reveal cipher/token/iv", async () => {
    for (const actor of [admin, operator]) { state.session = actor; const response = await GET(request("GET"), params()); expect(response.status).toBe(200); const body = await response.json(); expect(body.data).toMatchObject({ phoneNumberId: "synthetic-phone", tokenConfigured: true }); expect(body.data.tokenMasked).toBe("••••••••"); for (const value of ["synthetic-ciphertext", "synthetic-iv"]) expect(JSON.stringify(body)).not.toContain(value); expect(body.data).not.toHaveProperty("accessToken"); }
  });
  it("current CA clear retains the existing write/response contract", async () => { state.session = operator; const response = await PATCH(request("PATCH"), params()); expect(response.status).toBe(200); expect(await response.json()).toEqual({ data: { cleared: true } }); expect(await db().chapter.findUniqueOrThrow({ where: { id: chapterId } })).toMatchObject({ whatsappPhoneNumberId: null, whatsappTokenCiphertext: null, whatsappTokenIv: null }); });
});
