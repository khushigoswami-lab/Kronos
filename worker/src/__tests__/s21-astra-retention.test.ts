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
  it('treats only a missing directory during traversal as an empty scheduled sweep', async () => {
    const pinnedOpen = io.open.getMockImplementation()!;
    io.open.mockImplementation(async (file, ...args) => {
      if (String(file).endsWith('/missing')) throw Object.assign(new Error('missing root'), {code:'ENOENT'});
      return pinnedOpen(file, ...args);
    });
    await expect(new SponsorFailureRetention('/missing').sweep()).resolves.toBeUndefined();
    expect(io.readdir).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
  });
  it('does not swallow ENOENT raised by readdir inside an already pinned root', async () => {
    io.readdir.mockRejectedValue(Object.assign(new Error('lost directory read'), {code:'ENOENT'}));
    await expect(new SponsorFailureRetention('/private').sweep()).rejects.toThrow('lost directory read');
  });
  it.each(['lstat', 'unlink'] as const)('continues after an entry disappears during %s, deletes later expired files and keeps the earliest deadline', async boundary => {
    vi.setSystemTime(new Date('2026-10-15T12:00:00Z'));
    const suffix = `-${jobId}-${'a'.repeat(64)}.html`;
    const vanished = `${Date.now()-2}${suffix}`, expired = `${Date.now()-1}${suffix}`;
    const soon = `${Date.now()+1000}${suffix}`, later = `${Date.now()+2000}${suffix}`;
    let names = [vanished, expired, later, soon];
    io.readdir.mockImplementation(async () => [...names]);
    io.lstat.mockImplementation(async (file: string) => {
      if (boundary === 'lstat' && file.endsWith('/'+vanished)) { names = names.filter(n => n !== vanished); throw Object.assign(new Error('disappeared'), {code:'ENOENT'}); }
      return {...stat(), isFile: () => true};
    });
    io.unlink.mockImplementation(async (file: string) => {
      names = names.filter(n => !file.endsWith('/'+n));
      if (boundary === 'unlink' && file.endsWith('/'+vanished)) throw Object.assign(new Error('disappeared'), {code:'ENOENT'});
    });
    await new SponsorFailureRetention('/private').sweep();
    expect(names).toEqual([later, soon]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(names).toEqual([later]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(names).toEqual([]);
  });
  it.each(['lstat', 'unlink'] as const)('persists a new capture despite a concurrent %s ENOENT and preserves its next deadline', async boundary => {
    vi.setSystemTime(new Date('2026-10-15T12:00:00Z'));
    const suffix = `-${jobId}-${'a'.repeat(64)}.html`;
    const vanished = `${Date.now()-1}${suffix}`, soon = `${Date.now()+1000}${suffix}`;
    let names = [vanished, soon];
    const pinnedOpen = io.open.getMockImplementation()!;
    io.open.mockImplementation(async (file, ...args) => {
      const handle = await pinnedOpen(file, ...args);
      if (String(file).endsWith('.html')) names.push(String(file).split('/').at(-1)!);
      return handle;
    });
    io.readdir.mockImplementation(async () => [...names]);
    io.lstat.mockImplementation(async (file: string) => {
      if (boundary === 'lstat' && file.endsWith('/'+vanished)) { names = names.filter(n => n !== vanished); throw Object.assign(new Error('gone'), {code:'ENOENT'}); }
      return {...stat(), isFile: () => true};
    });
    io.unlink.mockImplementation(async (file: string) => {
      names = names.filter(n => !file.endsWith('/'+n));
      if (boundary === 'unlink' && file.endsWith('/'+vanished)) throw Object.assign(new Error('gone'), {code:'ENOENT'});
    });
    const capture = await new SponsorFailureRetention('/private').retain(jobId, 'new exact capture');
    expect(capture.status).toBe('saved');
    expect(io.writeFile).toHaveBeenCalledWith('new exact capture', {encoding:'utf8'});
    expect(names).toContain(capture.captureId+'.html');
    await vi.advanceTimersByTimeAsync(1000);
    expect(names).toEqual([capture.captureId+'.html']);
  });
  it.each(['lstat', 'unlink'] as const)('propagates non-ENOENT %s errors instead of treating them as missing-root recovery', async boundary => {
    const expired = `${Date.now()-1}-${jobId}-${'a'.repeat(64)}.html`;
    io.readdir.mockResolvedValue([expired]);
    io.lstat.mockResolvedValue({...stat(), isFile: () => true});
    io[boundary].mockRejectedValue(Object.assign(new Error('denied'), {code:'EACCES'}));
    await expect(new SponsorFailureRetention('/private').sweep()).rejects.toThrow('denied');
  });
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
