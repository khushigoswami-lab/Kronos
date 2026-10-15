// Unit tests for the GET /api/uploads/[...path] serve route.
//
// Why this exists: in production, member photo URLs come in two flavours.
//
//   /uploads/c/m/photo-v1.jpg   New MediaPreviewCard uploads — written by the
//                               app to UPLOAD_DIR (/app/uploads in prod). The
//                               serve route resolves <UPLOAD_DIR>/<path>.
//
//   /uploads/members/foo.jpg    Legacy paths — 102 prod members still have
//                               this shape in MemberProfile.memberPhotoUrl.
//                               The actual files live on the member_photos
//                               volume mounted at /app/public/uploads/members.
//                               Without a fallback, every legacy member's
//                               form preview is a broken image.
//
// The route MUST search both roots transparently, validate path traversal in
// each, and return 404 only if the file is missing from BOTH.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
// Filesystem regressions run as an authorized reader; separate K4 tests exercise the real authorization boundary.
vi.mock("@/lib/public-upload-access", () => ({ mayReadUploadedMedia: vi.fn(async () => true) }));
import fs from "fs";
import os from "os";
import path from "path";
import { NextRequest } from "next/server";
import { GET } from "./route";

let tmpRoot: string;
let newRoot: string; // <UPLOAD_DIR>
let legacyRoot: string; // <UPLOAD_DIR>/../public/uploads

beforeEach(() => {
  // Build a layout matching prod:
  //   tmp/
  //     uploads/                ← UPLOAD_DIR (new uploads)
  //     public/
  //       uploads/              ← legacy fallback root
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "upload-route-test-"));
  newRoot = path.join(tmpRoot, "uploads");
  legacyRoot = path.join(tmpRoot, "public", "uploads");
  fs.mkdirSync(newRoot, { recursive: true });
  fs.mkdirSync(legacyRoot, { recursive: true });
  process.env.UPLOAD_DIR = newRoot;
});

afterEach(() => {
  delete process.env.UPLOAD_DIR;
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function makeRequest(segments: string[]): NextRequest {
  const url = `http://localhost/api/uploads/${segments.join("/")}`;
  return new NextRequest(url);
}

function makeParams(segments: string[]) {
  return { params: Promise.resolve({ path: segments }) };
}

describe("GET /api/uploads/[...path] — root-1 (new uploads)", () => {
  it("refuses a member-path symlink that resolves to another chapter's bytes", async () => {
    fs.mkdirSync(path.join(newRoot, "c", "m"), { recursive: true });
    fs.mkdirSync(path.join(newRoot, "foreign"), { recursive: true });
    const target = path.join(newRoot, "foreign", "private.jpg");
    fs.writeFileSync(target, "synthetic foreign media");
    fs.symlinkSync(target, path.join(newRoot, "c", "m", "linked.jpg"), "file");
    expect((await GET(makeRequest(["c", "m", "linked.jpg"]), makeParams(["c", "m", "linked.jpg"]))).status).toBe(403);
  });
  it("serves a file from UPLOAD_DIR with the right content-type", async () => {
    const subdir = path.join(newRoot, "c", "m");
    fs.mkdirSync(subdir, { recursive: true });
    fs.writeFileSync(path.join(subdir, "photo-v1.jpg"), Buffer.from([0xff, 0xd8, 0xff]));

    const res = await GET(
      makeRequest(["c", "m", "photo-v1.jpg"]),
      makeParams(["c", "m", "photo-v1.jpg"]),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });
});

describe("GET /api/uploads/[...path] — root-2 (legacy fallback)", () => {
  it("falls back to <UPLOAD_DIR>/../public/uploads when missing in root-1", async () => {
    // Legacy URL: /uploads/members/kinnari-soni.jpg
    // File exists at <legacyRoot>/members/kinnari-soni.jpg, NOT at <newRoot>.
    const legacyMembers = path.join(legacyRoot, "members");
    fs.mkdirSync(legacyMembers, { recursive: true });
    fs.writeFileSync(
      path.join(legacyMembers, "kinnari-soni.jpg"),
      Buffer.from([0xff, 0xd8, 0xff]),
    );

    const res = await GET(
      makeRequest(["members", "kinnari-soni.jpg"]),
      makeParams(["members", "kinnari-soni.jpg"]),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("prefers root-1 when the same path exists in both roots", async () => {
    const segments = ["members", "dup.jpg"];
    fs.mkdirSync(path.join(newRoot, "members"), { recursive: true });
    fs.mkdirSync(path.join(legacyRoot, "members"), { recursive: true });
    fs.writeFileSync(path.join(newRoot, "members", "dup.jpg"), Buffer.from("NEW"));
    fs.writeFileSync(path.join(legacyRoot, "members", "dup.jpg"), Buffer.from("LEGACY"));

    const res = await GET(makeRequest(segments), makeParams(segments));
    const buf = Buffer.from(await res.arrayBuffer());

    expect(res.status).toBe(200);
    expect(buf.toString()).toBe("NEW");
  });
});

describe("GET /api/uploads/[...path] — 404 + traversal", () => {
  it("never serves retired layout assets through the generic upload route", async () => {
    const layoutPath = path.join(legacyRoot, "layouts", "chapter-a");
    fs.mkdirSync(layoutPath, { recursive: true });
    fs.writeFileSync(path.join(layoutPath, "legacy.png"), "private-layout");

    const res = await GET(
      makeRequest(["layouts", "chapter-a", "legacy.png"]),
      makeParams(["layouts", "chapter-a", "legacy.png"]),
    );

    expect(res.status).toBe(404);
  });

  it("returns 404 when the file is in neither root", async () => {
    const res = await GET(
      makeRequest(["nope", "missing.jpg"]),
      makeParams(["nope", "missing.jpg"]),
    );
    expect(res.status).toBe(404);
  });

  it("rejects path traversal targeting root-1", async () => {
    const segments = ["..", "secret.txt"];
    fs.writeFileSync(path.join(tmpRoot, "secret.txt"), "TOP-SECRET");

    const res = await GET(makeRequest(segments), makeParams(segments));
    // Either 403 (rejected by the traversal guard) or 404 (no match in
    // either root) — both communicate "not served". MUST NOT leak the file.
    expect([403, 404]).toContain(res.status);
    if (res.status === 200) {
      // Defensive: if it ever returns 200, fail loudly so we know.
      const text = await res.text();
      expect(text).not.toContain("TOP-SECRET");
    }
  });

  it("rejects path traversal targeting root-2 (legacy)", async () => {
    // Try to escape from /public/uploads up into /public.
    fs.writeFileSync(path.join(tmpRoot, "public", "secret.txt"), "PUBLIC-SECRET");
    const segments = ["..", "secret.txt"];

    const res = await GET(makeRequest(segments), makeParams(segments));
    expect([403, 404]).toContain(res.status);
    if (res.status === 200) {
      const text = await res.text();
      expect(text).not.toContain("PUBLIC-SECRET");
    }
  });
});
