import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ lookup: vi.fn(), memberRead: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { memberProfile: { findUnique: mocks.lookup }, member: { findMany: mocks.memberRead } } }));
import { GET, POST } from "./[token]/route";
beforeEach(() => {
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.clearAllMocks();
  mocks.lookup.mockResolvedValue({ member: { chapter: { id: "synthetic", settings: { publicPin: "1234" } } } });
});
afterEach(() => vi.unstubAllEnvs());
it.each([GET, POST])("legacy profile token refuses member data before chapter PIN (%#)", async (handler) => {
  const response = await handler(new NextRequest("http://localhost/api/profile/synthetic", { method: handler === GET ? "GET" : "POST" }), { params: Promise.resolve({ token: "synthetic" }) });
  expect(response.status).toBe(401);
  expect(mocks.lookup).toHaveBeenCalledExactlyOnceWith({ where: { profileToken: "synthetic" }, select: { member: { select: { chapter: { select: { id: true, settings: true } } } } } });
  expect(mocks.memberRead).not.toHaveBeenCalled();
});
