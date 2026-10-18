import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: { findUnique: vi.fn(), update: vi.fn() } }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: mocks.user } }));

import { GET, PUT } from "../profile/route";
import { hashPassword, verifyPassword } from "@/lib/auth-utils";

const actors = [
  { name: "showrunner", role: "LT_MEMBER", slugs: ["showrunner"] },
  { name: "showrunner+extended-lt", role: "LT_MEMBER", slugs: ["showrunner", "extended-lt"] },
  { name: "restricted-grant LT", role: "LT_MEMBER", slugs: [], pages: ["/showrunner"] },
  { name: "plain LT", role: "LT_MEMBER", slugs: [] },
  { name: "Chapter Admin", role: "CHAPTER_ADMIN", slugs: [] },
  { name: "Super Admin", role: "SUPER_ADMIN", slugs: [] },
  { name: "anonymous", role: "LT_MEMBER", slugs: [] },
  { name: "inactive user", role: "LT_MEMBER", slugs: ["showrunner"] },
  { name: "revoked designation", role: "LT_MEMBER", slugs: [] },
  { name: "inactive member", role: "LT_MEMBER", slugs: ["showrunner"] },
] as const;
let storedHash: string;
const currentPassword = "K62 synthetic current password";
const newPassword = "K62 synthetic replacement password";
function request(body: unknown) {
  return new NextRequest("http://localhost/api/profile", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

// Characterization only: removing own-user scoping or password verification
// must fail these tests. No new role/status exclusion policy is introduced.
describe("K62 CURRENT self-service profile behavior given a session", () => {
  beforeAll(async () => { storedHash = await hashPassword(currentPassword); });
  beforeEach(() => { vi.resetAllMocks(); });
  for (const actor of actors) {
    for (const operation of ["read", "rename", "password", "wrong password", "missing current password"] as const) {
      it(`${actor.name}: /api/profile ${operation} records CURRENT behavior`, async () => {
        mocks.auth.mockResolvedValue(actor.name === "anonymous" ? null : { user: {
          id: "k62-self", role: actor.role, designations: actor.slugs, allowedPages: "pages" in actor ? actor.pages : [],
        } });
        const user = { id: "k62-self", role: actor.role, firstName: "Before", status: actor.name === "inactive user" ? "INACTIVE" : "ACTIVE", passwordHash: storedHash };
        const project = (row: typeof user, select?: Record<string, unknown>) => select
          ? Object.fromEntries(Object.entries(row).filter(([key]) => select[key] === true)) : row;
        // Honor the real select projection so GET can detect password leakage.
        mocks.user.findUnique.mockImplementation(async ({ where, select }) => {
          if (where.id !== "k62-self") throw new Error("Unexpected account scope");
          return project(user, select);
        });
        mocks.user.update.mockImplementation(async ({ where, data, select }) => project({ ...user, ...data, id: where.id }, select));
        const body = operation === "rename" ? { firstName: "After", id: "k62-other", role: "SUPER_ADMIN" }
          : operation === "wrong password" ? { currentPassword: "K62 incorrect synthetic password", newPassword }
          : operation === "missing current password" ? { newPassword }
          : { currentPassword, newPassword };
        const response = operation === "read" ? await GET() : await PUT(request(body));
        const expected = actor.name === "anonymous" ? 401 : ["wrong password", "missing current password"].includes(operation) ? 400 : 200;
        expect(response.status).toBe(expected);
        const result = await response.json();
        expect(JSON.stringify(result)).not.toContain(storedHash);
        if (expected === 200) {
          expect(result.data.id).toBe("k62-self");
          expect(result.data).not.toHaveProperty("passwordHash");
          if (operation === "rename") {
            expect(result.data.firstName).toBe("After");
            expect(mocks.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "k62-self" }, data: { firstName: "After" } }));
          }
          if (operation === "password") {
            const data = mocks.user.update.mock.calls[0][0].data;
            expect(data.passwordHash).not.toBe(newPassword);
            expect(await verifyPassword(newPassword, data.passwordHash)).toBe(true);
            expect(mocks.user.update.mock.calls[0][0].where).toEqual({ id: "k62-self" });
          }
        } else expect(mocks.user.update).not.toHaveBeenCalled();
        console.info("K62_ROUTE_RESULT " + JSON.stringify({ actor: actor.name, method: operation === "read" ? "GET" : "PUT", path: "/api/profile", status: response.status, variant: `CURRENT self-service ${operation}`, test: `${actor.name}: /api/profile ${operation} records CURRENT behavior` }));
      });
    }
  }
});
