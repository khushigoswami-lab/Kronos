import { test } from "node:test";
import assert from "node:assert/strict";
import {
  collectAssetPaths,
  diffAssetPaths,
  deleteAssetFiles,
} from "../../src/lib/slide-content-assets.mjs";

// --- collectAssetPaths ---

test("collectAssetPaths returns empty array for null", () => {
  assert.deepEqual(collectAssetPaths(null), []);
});

test("collectAssetPaths returns empty array for undefined", () => {
  assert.deepEqual(collectAssetPaths(undefined), []);
});

test("collectAssetPaths returns empty array for number", () => {
  assert.deepEqual(collectAssetPaths(42), []);
});

test("collectAssetPaths returns empty array for plain string (not under prefix)", () => {
  assert.deepEqual(collectAssetPaths("hello"), []);
});

test("collectAssetPaths returns single path for { video_path: '/uploads/slide-content/c1/s1/x.mp4' }", () => {
  const result = collectAssetPaths({
    video_path: "/uploads/slide-content/c1/s1/x.mp4",
  });
  assert.deepEqual(result, ["/uploads/slide-content/c1/s1/x.mp4"]);
});

test("collectAssetPaths walks nested objects and arrays", () => {
  const config = {
    title: "Welcome",
    media: {
      logo: "/uploads/slide-content/c1/s1/logo.png",
      gallery: [
        "/uploads/slide-content/c1/s1/a.jpg",
        { src: "/uploads/slide-content/c1/s1/nested.webp" },
      ],
    },
    video_path: "/uploads/slide-content/c1/s1/intro.mp4",
  };
  const result = collectAssetPaths(config);
  assert.equal(result.length, 4);
  assert.ok(result.includes("/uploads/slide-content/c1/s1/logo.png"));
  assert.ok(result.includes("/uploads/slide-content/c1/s1/a.jpg"));
  assert.ok(result.includes("/uploads/slide-content/c1/s1/nested.webp"));
  assert.ok(result.includes("/uploads/slide-content/c1/s1/intro.mp4"));
});

test("collectAssetPaths ignores strings that don't start with the prefix", () => {
  const config = {
    member_photo: "/uploads/members/x.jpg",
    short: "/uploads/",
    https_url: "https://example.com/image.jpg",
    plain: "no leading slash",
    asset: "/uploads/slide-content/c1/s1/keep.png",
  };
  const result = collectAssetPaths(config);
  assert.deepEqual(result, ["/uploads/slide-content/c1/s1/keep.png"]);
});

// --- diffAssetPaths ---

test("diffAssetPaths returns paths in old but not new", () => {
  const oldConfig = {
    a: "/uploads/slide-content/c/s/old1.png",
    b: "/uploads/slide-content/c/s/keep.png",
  };
  const newConfig = {
    a: "/uploads/slide-content/c/s/new1.png",
    b: "/uploads/slide-content/c/s/keep.png",
  };
  const result = diffAssetPaths(oldConfig, newConfig);
  assert.deepEqual(result, ["/uploads/slide-content/c/s/old1.png"]);
});

test("diffAssetPaths returns empty when old and new have same paths", () => {
  const oldConfig = {
    a: "/uploads/slide-content/c/s/x.png",
    b: "/uploads/slide-content/c/s/y.png",
  };
  const newConfig = {
    a: "/uploads/slide-content/c/s/x.png",
    b: "/uploads/slide-content/c/s/y.png",
  };
  const result = diffAssetPaths(oldConfig, newConfig);
  assert.deepEqual(result, []);
});

test("diffAssetPaths returns all old paths when new has none", () => {
  const oldConfig = {
    a: "/uploads/slide-content/c/s/x.png",
    b: "/uploads/slide-content/c/s/y.png",
  };
  const newConfig = { title: "no media here" };
  const result = diffAssetPaths(oldConfig, newConfig);
  assert.equal(result.length, 2);
  assert.ok(result.includes("/uploads/slide-content/c/s/x.png"));
  assert.ok(result.includes("/uploads/slide-content/c/s/y.png"));
});

// --- deleteAssetFiles ---

function makeMockFs({ unlinkImpl } = {}) {
  const calls = [];
  const fsImpl = {
    unlink: async (p) => {
      calls.push(p);
      if (unlinkImpl) {
        return unlinkImpl(p);
      }
    },
  };
  return { fsImpl, calls };
}

test("deleteAssetFiles calls fs.unlink for each path under the prefix", async () => {
  const { fsImpl, calls } = makeMockFs();
  const paths = [
    "/uploads/slide-content/c1/s1/a.png",
    "/uploads/slide-content/c1/s1/b.mp4",
  ];
  const result = await deleteAssetFiles(paths, {
    publicDir: "/var/app/public",
    fsImpl,
  });
  assert.equal(calls.length, 2);
  // Confirm joined absolute paths land under publicDir
  assert.ok(calls[0].includes("a.png"));
  assert.ok(calls[1].includes("b.mp4"));
  assert.equal(result.deleted.length, 2);
  assert.equal(result.skipped.length, 0);
  assert.equal(result.failed.length, 0);
});

test("deleteAssetFiles REFUSES to delete a path NOT starting with /uploads/slide-content/", async () => {
  const { fsImpl, calls } = makeMockFs();
  const paths = [
    "/etc/passwd",
    "../../../foo",
    "/uploads/members/x.jpg",
    "/uploads/slide-content/c/s/ok.png",
  ];
  const result = await deleteAssetFiles(paths, {
    publicDir: "/var/app/public",
    fsImpl,
  });
  // Only the safe path should have been unlinked
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("ok.png"));
  // The unsafe paths should be tracked in failed[] (refused)
  assert.equal(result.deleted.length, 1);
  assert.equal(result.failed.length, 3);
  for (const f of result.failed) {
    assert.match(f.error, /refus|prefix|unsafe/i);
  }
});

test("deleteAssetFiles swallows ENOENT gracefully (counted as skipped)", async () => {
  const { fsImpl } = makeMockFs({
    unlinkImpl: () => {
      const err = new Error("file not found");
      err.code = "ENOENT";
      throw err;
    },
  });
  const result = await deleteAssetFiles(
    ["/uploads/slide-content/c/s/missing.png"],
    { publicDir: "/var/app/public", fsImpl }
  );
  assert.equal(result.deleted.length, 0);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.failed.length, 0);
  assert.equal(result.skipped[0], "/uploads/slide-content/c/s/missing.png");
});

test("deleteAssetFiles refuses paths that try to escape publicDir via ..", async () => {
  const calls = [];
  const fsImpl = { unlink: async (p) => { calls.push(p); } };
  const result = await deleteAssetFiles(
    [
      "/uploads/slide-content/../../../etc/passwd",
      "/uploads/slide-content/c1/s1/../../../tmp/x",
      "/uploads/slide-content/c1/s1/ok.png",
    ],
    { publicDir: "/var/app/public", fsImpl }
  );
  assert.strictEqual(calls.length, 1, "only the legit path should reach unlink");
  assert.ok(calls[0].endsWith("ok.png"), `expected ok.png, got ${calls[0]}`);
  assert.strictEqual(result.failed.length, 2);
  assert.ok(result.failed.every((f) => f.error.toLowerCase().includes("refused") || f.error.toLowerCase().includes("outside")));
});

test("deleteAssetFiles reports other errors in failed[] (EACCES)", async () => {
  const { fsImpl } = makeMockFs({
    unlinkImpl: () => {
      const err = new Error("permission denied");
      err.code = "EACCES";
      throw err;
    },
  });
  const result = await deleteAssetFiles(
    ["/uploads/slide-content/c/s/locked.png"],
    { publicDir: "/var/app/public", fsImpl }
  );
  assert.equal(result.deleted.length, 0);
  assert.equal(result.skipped.length, 0);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].path, "/uploads/slide-content/c/s/locked.png");
  assert.match(result.failed[0].error, /EACCES|permission/i);
});
