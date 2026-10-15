import { afterEach, beforeEach, expect, test, vi } from "vitest";
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), lstat: vi.fn(), realpath: vi.fn(), unlink: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { rntUploadLog: { findMany: mocks.findMany } } }));
vi.mock("node:fs/promises", () => ({ lstat: mocks.lstat, realpath: mocks.realpath, unlink: mocks.unlink }));
const NOW = new Date("2026-10-15T12:00:00Z");
const UUID = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const root = path.join(process.cwd(), "uploads", "rnt-swap");
const file = path.join(root, `${UUID}.pptx`);
const old = (id = UUID) => ({ id, downloadId: id, createdAt: new Date(NOW.getTime() - 86400000) });
const regular = { isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false, nlink: 1 };
const directory = { isDirectory: () => true, isFile: () => false, isSymbolicLink: () => false };

beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(NOW);
  mocks.findMany.mockReset().mockResolvedValue([old()]);
  mocks.lstat.mockReset().mockImplementation(async (p: string) => p.endsWith(".pptx") ? regular : directory);
  mocks.realpath.mockReset().mockImplementation(async (p: string) => p);
  mocks.unlink.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => {
  const retention = await import("@/lib/rnt-retention").catch(() => null);
  await retention?.stopRntRetention();
  vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs();
});

test("real app instrumentation schedules deletion of never-downloaded successful output and preserves audit rows", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  const { register } = await import("../../instrumentation");
  await register();
  await vi.advanceTimersByTimeAsync(0);
  expect(mocks.unlink).toHaveBeenCalledWith(file);
  expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ createdAt: { lte: new Date(NOW.getTime() - 86400000) }, downloadId: { not: null } }),
    take: 200, select: { id: true, downloadId: true, createdAt: true },
  }));
  // The persistence mock intentionally offers no delete/update operation.
  expect(Object.keys((await import("@/lib/prisma")).prisma.rntUploadLog)).toEqual(["findMany"]);
  await vi.advanceTimersByTimeAsync(60000);
  expect(mocks.findMany).toHaveBeenCalledTimes(2);
});

test("installed Next server registration caller reaches the app hook once without a server/build/network", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  const fixture = path.join(process.cwd(), "artifacts/pathway-K/K4-XML-RETENTION-FIX/private/next-caller-synthetic");
  mkdirSync(path.join(fixture, "build/server"), { recursive: true });
  const bridge = globalThis as typeof globalThis & { __syntheticRntRegister?: () => Promise<void> };
  bridge.__syntheticRntRegister = (await import("../../instrumentation")).register;
  writeFileSync(path.join(fixture, "build/server/instrumentation.js"), "exports.register = () => globalThis.__syntheticRntRegister();\n");
  try {
    const require = createRequire(import.meta.url);
    const { ensureInstrumentationRegistered } = require("next/dist/server/lib/router-utils/instrumentation-globals.external.js");
    await ensureInstrumentationRegistered(fixture, "build");
    await ensureInstrumentationRegistered(fixture, "build");
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.unlink).toHaveBeenCalledWith(file);
  } finally { delete bridge.__syntheticRntRegister; }
});

test("scheduled cleanup removes real SYNTHETIC never-downloaded output despite fresh mtime and keeps active/unknown files and all logs", async () => {
  const fs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  const fixture = path.join(process.cwd(), "artifacts/pathway-K/K4-XML-RETENTION-FIX/private/storage-synthetic");
  const outputs = path.join(fixture, "uploads/rnt-swap");
  await fs.mkdir(outputs, { recursive: true });
  const active = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
  const unknown = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
  for (const id of [UUID, active, unknown]) await fs.writeFile(path.join(outputs, `${id}.pptx`), "SYNTHETIC inert bytes");
  await fs.utimes(path.join(outputs, `${UUID}.pptx`), NOW, NOW);
  const logs = [old(), { ...old(active), createdAt: new Date(NOW.getTime() - 86399999) }];
  mocks.findMany.mockImplementation(async args => logs.filter(row => row.createdAt <= args.where.createdAt.lte));
  mocks.lstat.mockImplementation(fs.lstat); mocks.realpath.mockImplementation(fs.realpath); mocks.unlink.mockImplementation(fs.unlink);
  vi.spyOn(process, "cwd").mockReturnValue(fixture);
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  await (await import("../../instrumentation")).register();
  await vi.advanceTimersByTimeAsync(0);
  await vi.waitFor(() => expect(mocks.unlink).toHaveBeenCalledWith(path.join(outputs, `${UUID}.pptx`)));
  await expect(fs.lstat(path.join(outputs, `${UUID}.pptx`))).rejects.toMatchObject({ code: "ENOENT" });
  for (const id of [active, unknown]) expect(await fs.readFile(path.join(outputs, `${id}.pptx`), "utf8")).toBe("SYNTHETIC inert bytes");
  expect(logs).toHaveLength(2);
  expect(logs[0].createdAt).toEqual(new Date(NOW.getTime() - 86400000));
});

test.each(["edge", "build"])("instrumentation does not start cleanup in %s", async mode => {
  vi.stubEnv("NEXT_RUNTIME", mode === "edge" ? "edge" : "nodejs");
  if (mode === "build") vi.stubEnv("NEXT_PHASE", "phase-production-build");
  await (await import("../../instrumentation")).register();
  await vi.advanceTimersByTimeAsync(120000);
  expect(mocks.findMany).not.toHaveBeenCalled();
});

test.each([
  { downloadId: "../foreign" }, { downloadId: `${UUID}.pptx/../other` }, { downloadId: "foreign.pptx" },
  { downloadId: null }, { id: "foreign-row" },
  { createdAt: new Date(NOW.getTime() - 86400000 + 1) }, { createdAt: new Date(NOW.getTime() + 1) }, { createdAt: new Date("invalid") },
])("retains active/unexpired/unknown/foreign entry %j", async patch => {
  mocks.findMany.mockResolvedValue([{ ...old(), ...patch }]);
  await (await import("@/lib/rnt-retention")).cleanupExpiredRntOutputs();
  expect(mocks.unlink).not.toHaveBeenCalled();
});

test.each(["uploads-link", "root-link", "file-link", "foreign-root", "foreign-file", "hardlink", "directory"])("never follows symlinks or foreign paths: %s", async mode => {
  mocks.lstat.mockImplementation(async (p: string) => {
    if ((mode === "uploads-link" && p === path.dirname(root)) || (mode === "root-link" && p === root) || (mode === "file-link" && p === file))
      return { ...regular, isSymbolicLink: () => true };
    if (p === file) return mode === "directory" ? directory : { ...regular, nlink: mode === "hardlink" ? 2 : 1 };
    return directory;
  });
  mocks.realpath.mockImplementation(async (p: string) => ((mode === "foreign-root" && p === root) || (mode === "foreign-file" && p === file)) ? path.join(process.cwd(), "foreign") : p);
  await (await import("@/lib/rnt-retention")).cleanupExpiredRntOutputs();
  expect(mocks.unlink).not.toHaveBeenCalled();
});

test("ENOENT on one output is benign, permission failure is bounded, next entry is still removed", async () => {
  const ids = [UUID, "aaaaaaaa-aaaa-4aaa-8aaa-000000000002", "aaaaaaaa-aaaa-4aaa-8aaa-000000000003"];
  mocks.findMany.mockResolvedValue(ids.map(id => old(id)));
  mocks.unlink.mockRejectedValueOnce(Object.assign(Error("gone"), { code: "ENOENT" }))
    .mockRejectedValueOnce(Object.assign(Error("denied"), { code: "EACCES" })).mockResolvedValueOnce(undefined);
  const result = await (await import("@/lib/rnt-retention")).cleanupExpiredRntOutputs();
  expect(result).toMatchObject({ removed: 1, missing: 1, failed: 1 });
  expect(mocks.unlink).toHaveBeenCalledTimes(3);
});

test("bounded pages advance past missing/failed old audit rows and wrap without deleting logs", async () => {
  const rows = Array.from({ length: 200 }, (_, i) => old(`aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, "0")}`));
  mocks.findMany.mockResolvedValueOnce(rows).mockResolvedValueOnce([old()]).mockResolvedValueOnce([]);
  mocks.lstat.mockImplementation(async (p: string) => {
    if (p.endsWith(".pptx")) throw Object.assign(Error("gone"), { code: "ENOENT" });
    return directory;
  });
  const { cleanupExpiredRntOutputs } = await import("@/lib/rnt-retention");
  await cleanupExpiredRntOutputs(); await cleanupExpiredRntOutputs(); await cleanupExpiredRntOutputs();
  expect(mocks.findMany.mock.calls[1][0]).toMatchObject({ cursor: { id: rows[199].id }, skip: 1, take: 200 });
  expect(mocks.findMany.mock.calls[2][0]).not.toHaveProperty("cursor");
  expect(mocks.lstat.mock.calls.filter(([p]) => String(p).endsWith(".pptx"))).toHaveLength(201);
});

test("startup is singleton, scheduled and direct calls cannot overlap, stop drains current work and prevents later deletion", async () => {
  let release!: (rows: ReturnType<typeof old>[]) => void;
  mocks.findMany.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  const retention = await import("@/lib/rnt-retention");
  retention.startRntRetention(); retention.startRntRetention();
  await vi.advanceTimersByTimeAsync(120000);
  expect(mocks.findMany).toHaveBeenCalledTimes(1);
  await retention.cleanupExpiredRntOutputs();
  expect(mocks.findMany).toHaveBeenCalledTimes(1);
  let stopped = false;
  const stopping = retention.stopRntRetention().then(() => { stopped = true; });
  await Promise.resolve(); expect(stopped).toBe(false);
  release([old()]); await stopping;
  expect(mocks.unlink).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(180000);
  expect(mocks.findMany).toHaveBeenCalledTimes(1);
});

test.each(["SIGTERM", "SIGINT"] as const)("app startup installs shutdown cleanup for %s", async signal => {
  const listener = vi.spyOn(process, "once");
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  await (await import("../../instrumentation")).register();
  await vi.advanceTimersByTimeAsync(0);
  const handler = listener.mock.calls.find(([event]) => event === signal)?.[1];
  expect(handler).toBeTypeOf("function");
  handler!();
  await vi.advanceTimersByTimeAsync(120000);
  expect(mocks.findMany).toHaveBeenCalledTimes(1);
});

test("scheduled query failures do not produce unhandled rejection and retry at next interval", async () => {
  mocks.findMany.mockRejectedValueOnce(Error("offline mocked failure"));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  (await import("@/lib/rnt-retention")).startRntRetention();
  await vi.advanceTimersByTimeAsync(0); await vi.advanceTimersByTimeAsync(60000);
  expect(mocks.findMany).toHaveBeenCalledTimes(2);
  expect(mocks.unlink).toHaveBeenCalledWith(file);
  expect(warn).toHaveBeenCalled();
});

test("shutdown drains a failed admitted query without rejecting or scheduling more work", async () => {
  let reject!: (error: Error) => void;
  mocks.findMany.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const retention = await import("@/lib/rnt-retention");
  retention.startRntRetention(); await vi.advanceTimersByTimeAsync(0);
  const stopping = retention.stopRntRetention();
  reject(Error("SYNTHETIC query failure during shutdown"));
  await expect(stopping).resolves.toBeUndefined();
  await vi.advanceTimersByTimeAsync(120000);
  expect(mocks.findMany).toHaveBeenCalledTimes(1);
});
