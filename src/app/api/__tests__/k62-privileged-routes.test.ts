/// <reference types="vite/client" />
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => {
  const model = () => ({
    findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn<(query?: { select?: unknown }) => Promise<unknown[]>>().mockResolvedValue([]), count: vi.fn(async () => 0),
    create: vi.fn(), update: vi.fn(), delete: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn(),
  });
  return { auth: vi.fn(), db: {
    user: model(), chapter: model(), member: model(), chapterDesignation: model(), userChapterAccess: model(),
    platformSettings: model(), bniCredential: model(), bniFetchSchedule: model(), bniFetchJob: model(),
    bniFetchHistory: model(), roleDefinition: model(), scoringRule: model(),
    checkoutQuote: model(), pendingCheckout: model(),
    $transaction: vi.fn(),
  } };
});
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("@/lib/billing/module-entitlements", () => ({
  loadChapterModuleEntitlements: vi.fn(async () => ({ modules: [] })),
}));

const chapterId = "11111111-1111-4111-8111-111111111111";
const stamp = new Date("2026-10-18T00:00:00Z");
const endpoints = [
  ["chapters/[chapterId]/lt-users", ["GET", "POST"]],
  ["chapters/[chapterId]/lt-users/[userId]", ["GET", "PATCH", "DELETE"]],
  ["chapters/[chapterId]/lt-users/[userId]/reset-password", ["POST"]],
  ["chapters", ["GET", "POST"]], ["chapters/[chapterId]", ["PUT", "DELETE"]],
  ["me/chapter-access", ["GET", "POST"]], ["me/chapter-access/[chapterId]", ["DELETE"]],
  ["me/chapter-access/switch", ["POST"]],
  ["users", ["GET", "POST"]], ["users/[id]", ["GET", "PUT", "DELETE"]],
  ["admin/role-defaults", ["GET"]], ["admin/role-defaults/versions", ["POST"]],
  ["chapters/[chapterId]/role-definitions/[roleId]", ["DELETE"]],
  ["chapters/[chapterId]/settings", ["GET", "PATCH"]],
  ["chapters/[chapterId]/scheduling", ["GET", "PATCH"]],
  ["chapters/[chapterId]/public-token", ["GET", "POST"]],
  ["chapters/[chapterId]/whatsapp-settings", ["GET", "PATCH"]],
  ["chapters/[chapterId]/scoring-rules", ["PUT"]],
  ["scoring-rules", ["PUT"]],
  ["chapters/[chapterId]/bni-credentials", ["GET", "POST", "DELETE"]],
  ["chapters/[chapterId]/bni-credentials/status", ["GET"]],
  ["chapters/[chapterId]/bni-schedule", ["GET", "PUT"]],
  ["chapters/[chapterId]/bni-fetch", ["POST"]],
  ["chapters/[chapterId]/bni-fetch/status", ["GET"]],
  ["chapters/[chapterId]/bni-fetch/history", ["GET"]],
  ["chapters/[chapterId]/bni-fetch/commands", ["POST"]],
  ["admin/billing-settings", ["GET", "PATCH"]],
  ["admin/page-plan-map", ["GET", "PUT"]],
  ["admin/vouchers", ["GET", "POST"]], ["admin/vouchers/[id]", ["GET", "PATCH", "DELETE"]],
  ["modules", ["GET", "POST"]], ["modules/[id]", ["GET", "PUT", "DELETE"]],
  ["modules/[id]/sub-features", ["POST"]], ["modules/[id]/sub-features/[subFeatureId]", ["PUT", "DELETE"]],
  ["chapters/[chapterId]/renew", ["POST"]],
  ["chapters/[chapterId]/purchase-quote", ["POST"]],
  ["chapters/[chapterId]/service-purchases/[id]", ["PATCH"]],
  ["public/signup/create-order", ["POST"]], ["public/signup/verify", ["POST"]],
] as const;

type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
const loaders = import.meta.glob< Record<string, Handler> >(["../**/route.ts", "!../**/stats/**", "!../**/central-stats/**", "!../internal/**", "!../public/**"]);
const paymentLoaders = import.meta.glob<Record<string, Handler>>("../public/signup/{create-order,verify}/route.ts");
const routes: Record<string, Record<string, Handler>> = {};
const actors = ["showrunner", "showrunner+extended-lt", "restricted-grant LT", "plain LT", "anonymous", "inactive user", "revoked designation", "inactive member"];

// Regression caught: removing/changing any real route guard must expose a 2xx,
// validation error or unexpected persistence read, failing the literal 401/403.
describe("K62 privileged server routes", () => {
  beforeAll(async () => {
    for (const [file] of endpoints) routes[file] = await (loaders[`../${file}/route.ts`] ?? paymentLoaders[`../${file}/route.ts`])();
  }, 120_000);
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.chapter.findUnique.mockResolvedValue({ id: chapterId, status: "ACTIVE", settings: {}, updatedAt: stamp });
    mocks.db.userChapterAccess.findUnique.mockResolvedValue(null);
    mocks.db.checkoutQuote.findUnique.mockResolvedValue({ chapterId, totalPaise: BigInt(1) });
    mocks.db.pendingCheckout.findUnique.mockResolvedValue({ chapterId, referenceId: "k62-reference", quote: { pendingOnboardingId: null } });
    mocks.db.$transaction.mockImplementation(() => { throw new Error("K62 unauthorized persistence reached"); });
  });

  for (const role of ["CHAPTER_ADMIN", "SUPER_ADMIN"]) {
    for (const file of ["chapters/[chapterId]/scheduling", "chapters/[chapterId]/settings", "chapters/[chapterId]/lt-users", "chapters/[chapterId]/bni-credentials"]) {
      const actor = role === "CHAPTER_ADMIN" ? "Chapter Admin" : "Super Admin";
      it(`${actor}: GET /api/${file} retains management read`, async () => {
        mocks.auth.mockResolvedValue({ user: { id: "k62-actor", role, chapterId } });
        mocks.db.user.findUnique.mockResolvedValue({ id: "k62-actor", role, chapterId, memberId: null, status: "ACTIVE", activationPending: false, updatedAt: stamp });
        const response = await routes[file].GET(new NextRequest(`http://localhost/api/${file}`), { params: Promise.resolve({ chapterId }) });
        expect(response.status).toBe(200);
        console.info("K62_ROUTE_RESULT " + JSON.stringify({ actor, method: "GET", path: `/api/${file}`, status: response.status, test: `${actor}: GET /api/${file} retains management read` }));
      });
    }
  }

  for (const actor of actors) {
    for (const [file, methods] of endpoints) {
      for (const method of methods) {
        const legacySchedulingRead = file === "chapters/[chapterId]/scheduling" && method === "GET"
          && ["plain LT", "revoked designation", "inactive member"].includes(actor);
        it(`${actor}: ${method} /api/${file} ${legacySchedulingRead ? "preserves legacy read" : "refuses privileged access"}`, async () => {
          const pages = actor === "restricted-grant LT" ? ["/showrunner"] : [];
          const slugs = actor === "showrunner+extended-lt" ? ["showrunner", "extended-lt"]
            : ["showrunner", "inactive user", "inactive member"].includes(actor) ? ["showrunner"] : [];
          mocks.auth.mockResolvedValue(actor === "anonymous" ? null : { user: { id: "k62-actor", role: "LT_MEMBER", chapterId, memberId: "k62-member", allowedPages: pages, designations: slugs, planKeys: ["ppt"] } });
          mocks.db.user.findUnique.mockResolvedValue({ id: "k62-actor", role: "LT_MEMBER", chapterId, memberId: "k62-member", allowedPages: pages, activationPending: false, status: actor === "inactive user" ? "INACTIVE" : "ACTIVE", updatedAt: stamp });
          mocks.db.member.findFirst.mockResolvedValue(actor === "inactive member" ? null : { id: "k62-member", chapterId, status: "ACTIVE" });
          mocks.db.chapterDesignation.findMany.mockResolvedValue(slugs.map(slug => ({ updatedAt: stamp, roleDefinition: { slug, isActive: true, updatedAt: stamp } })));
          expect(routes[file][method], `${method} export must exist`).toBeTypeOf("function");
          const body = file === "public/signup/create-order" ? { quoteId: "k62-quote" }
            : file === "public/signup/verify" ? { reference_id: "k62-reference" } : {};
          const request = new NextRequest(`http://localhost/api/${file.replace("[chapterId]", chapterId)}`, { method, ...(method === "GET" ? {} : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }) });
          const response = await routes[file][method](request, { params: Promise.resolve({ chapterId, userId: "k62-target", id: "k62-target", roleId: "k62-role", subFeatureId: "k62-feature" }) });
          expect(response.status).toBe(actor === "anonymous" ? 401 : legacySchedulingRead ? 200 : 403);
          expect(mocks.db.$transaction).not.toHaveBeenCalled();
          expect(mocks.db.user.create).not.toHaveBeenCalled();
          expect(mocks.db.user.update).not.toHaveBeenCalled();
          expect(mocks.db.user.delete).not.toHaveBeenCalled();
          console.info("K62_ROUTE_RESULT " + JSON.stringify({ actor, method, path: `/api/${file}`, status: response.status, test: `${actor}: ${method} /api/${file} ${legacySchedulingRead ? "preserves legacy read" : "refuses privileged access"}` }));
        });
      }
    }
  }
});
