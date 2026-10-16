import { expect, it, vi } from "vitest";
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findMany: vi.fn(async () => [
  { id: "synthetic-protected", status: "ACTIVE", settings: { publicPin: "1234" } },
]) } } }));
import { NextRequest } from "next/server";
import { GET } from "./route";
import { mkdir, writeFile, unlink, rmdir } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
it("generic upload serving refuses R&T results regardless of guessed UUID or path casing", async () => {
  const id = crypto.randomUUID();
  await mkdir("uploads/rnt-swap", { recursive: true });
  await writeFile(`uploads/rnt-swap/${id}.pptx`, "synthetic private deck", { flag: "wx" });
  try {
  for (const prefix of ["rnt-swap", "RNT-SWAP"]) {
    const response = await GET(new NextRequest("http://localhost/api/uploads/test"), { params: Promise.resolve({ path: [prefix, `${id}.pptx`] }) });
    expect(response.status).toBe(404);
  }
  } finally { await unlink(`uploads/rnt-swap/${id}.pptx`); }
});
it("PIN-protected member media refuses access without a PIN cookie even when the file exists", async () => {
  const root = path.resolve("artifacts/pathway-K/K4-TAKEOVER/private", `media-${crypto.randomUUID()}`);
  await mkdir(path.join(root, "members"), { recursive: true });
  await writeFile(path.join(root, "members", "synthetic.jpg"), "synthetic private image", { flag: "wx" });
  vi.stubEnv("UPLOAD_DIR", root);
  vi.stubEnv("APP_SECRET", "synthetic-k41-only-0123456789abcdef0123456789");
  try {
    const response = await GET(new NextRequest("http://localhost/api/uploads/members/synthetic.jpg"), { params: Promise.resolve({ path: ["members", "synthetic.jpg"] }) });
    expect(response.status).toBe(401);
  } finally {
    vi.unstubAllEnvs();
    await unlink(path.join(root, "members", "synthetic.jpg"));
    await rmdir(path.join(root, "members")); await rmdir(root);
  }
});
