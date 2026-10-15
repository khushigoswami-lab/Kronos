import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { io, state } = vi.hoisted(() => ({
  io: { lstat: vi.fn(), mkdir: vi.fn(), open: vi.fn(), readdir: vi.fn(), unlink: vi.fn(), writeFile: vi.fn() },
  state: { uid: 1001, mode: 0o700 },
}));
vi.mock("node:process", () => ({ default: { platform: "linux", getuid: () => 1001 } }));
vi.mock("node:fs", async importOriginal => {
  const original = await importOriginal<typeof import("node:fs")>();
  return { ...original, constants: { ...original.constants, O_DIRECTORY: 0o200000, O_NOFOLLOW: 0o400000, O_CREAT: 0o100, O_EXCL: 0o200 } };
});
vi.mock("node:fs/promises", () => io);
import { SponsorFailureRetention } from "../../../src/lib/import/s2-1-sponsor-retention";
const jobId = "11111111-1111-4111-8111-111111111111";
const stat = (uid = state.uid, mode = state.mode) => ({ uid, mode, dev: 1, ino: 55, isDirectory: () => true, isSymbolicLink: () => false });
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); state.uid = 1001; state.mode = 0o700;
  io.lstat.mockImplementation(async (path: string) => path === "/" ? stat(0, 0o755) : stat());
  io.mkdir.mockResolvedValue(undefined); io.readdir.mockResolvedValue([]);
  io.open.mockImplementation(async (path: string) => {
    const pinned = path === "/" ? stat(0, 0o755) : stat();
    return { fd: path === "/" ? 10 : 11, stat: async () => pinned, close: vi.fn(), writeFile: io.writeFile };
  });
});
afterEach(() => { vi.useRealTimers(); });
describe("S21 Astra private owned retention (mock Linux filesystem)", () => {
  it.each([[9999, 0o700], [1001, 0o777], [1001, 0o750]])("rejects foreign/readable/writable existing root uid=%s mode=%s", async (uid, mode) => {
    state.uid = uid; state.mode = mode;
    await expect(new SponsorFailureRetention("/private").retain(jobId, "fake html")).rejects.toThrow();
    expect(io.writeFile).not.toHaveBeenCalled();
  });
  it("creates captures relative to the pinned descriptor, even if the directory pathname is replaced", async () => {
    const pinnedOpen = io.open.getMockImplementation()!;
    io.open.mockImplementation(async (path, ...args) => {
      const handle = await pinnedOpen(path, ...args);
      if (String(path).endsWith("/private")) state.uid = 9999; // pathname now refers to a foreign inode
      return handle;
    });
    await new SponsorFailureRetention("/private").retain(jobId, "fake exact html");
    const create = io.open.mock.calls.find(([, flags]) => Boolean(flags & 0o100));
    expect(create?.[0]).toMatch(/^\/proc\/self\/fd\/11\/\d{13}-.*\.html$/);
    expect(io.writeFile).toHaveBeenCalledWith("fake exact html", { encoding: "utf8" });
    expect(state.uid).toBe(9999);
    expect(io.open.mock.calls.every(([path]) => path === "/" || String(path).startsWith("/proc/self/fd/"))).toBe(true);
  });
  it("rejects an unsafe writable ancestor before attempting to create the private child", async () => {
    state.mode = 0o777;
    await expect(new SponsorFailureRetention("/unsafe/private").retain(jobId, "fake html")).rejects.toThrow(/ancestor/);
    expect(io.mkdir).not.toHaveBeenCalled();
  });
  it("uses no-follow directory opens and exclusive no-follow 0600 capture creation", async () => {
    await new SponsorFailureRetention("/private").retain(jobId, "fake html");
    const { constants } = await import("node:fs");
    const create = io.open.mock.calls.find(([, flags]) => Boolean(flags & constants.O_CREAT));
    expect(create?.[1] & constants.O_EXCL).toBeTruthy();
    expect(create?.[1] & constants.O_NOFOLLOW).toBeTruthy();
    expect(create?.[2]).toBe(0o600);
    expect(io.open.mock.calls.filter(([, flags]) => !(flags & constants.O_CREAT)).every(([, flags]) => Boolean(flags & constants.O_DIRECTORY) && Boolean(flags & constants.O_NOFOLLOW))).toBe(true);
  });
  it("sweeps expired captures and schedules the next deadline without another request", async () => {
    vi.setSystemTime(new Date("2026-10-15T12:00:00Z"));
    const suffix = `-${jobId}-${"a".repeat(64)}.html`;
    const expired = `${Date.now() - 1}${suffix}`, fresh = `${Date.now() + 1000}${suffix}`;
    let names = [expired, fresh, "unrelated.html"];
    io.readdir.mockImplementation(async () => names);
    io.lstat.mockResolvedValue({ ...stat(), isFile: () => true });
    io.unlink.mockImplementation(async (path: string) => { names = names.filter(name => !path.endsWith("/" + name)); });
    await new SponsorFailureRetention("/private").sweep();
    expect(names).toEqual([fresh, "unrelated.html"]);
    expect(io.unlink).toHaveBeenCalledWith(`/proc/self/fd/11/${expired}`);
    await vi.advanceTimersByTimeAsync(999);
    expect(names).toContain(fresh);
    await vi.advanceTimersByTimeAsync(1);
    expect(names).toEqual(["unrelated.html"]);
  });
});
