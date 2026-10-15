import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { io } = vi.hoisted(() => ({io:{open:vi.fn(), readdir:vi.fn(), lstat:vi.fn(), unlink:vi.fn(), mkdir:vi.fn()}}));
vi.mock("node:process", () => ({default:{platform:"linux", getuid:() => 1001}}));
vi.mock("node:os", () => ({tmpdir:() => "/tmp"}));
vi.mock("node:path", async original => {
  const actual = await original<typeof import("node:path")>();
  return {...actual, join:actual.posix.join};
});
vi.mock("node:fs", async original => {
  const actual = await original<typeof import("node:fs")>();
  return {...actual, constants:{...actual.constants, O_DIRECTORY:0o200000, O_NOFOLLOW:0o400000}};
});
vi.mock("node:fs/promises", () => io);

const suffix = '-11111111-1111-4111-8111-111111111111-'+'a'.repeat(64)+'.html';
const hour = 60*60*1000;
const flush = async () => { for(let n=0;n<40;n++) await Promise.resolve(); };
let names: string[], expired: string, fresh: string;
let active = 0, peak = 0;
beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-15T12:00:00Z')); vi.clearAllMocks();
  expired = `${Date.now()-1}${suffix}`; fresh = `${Date.now()+2*hour}${suffix}`;
  names = [expired,fresh,'unrelated.html']; active=0; peak=0;
  vi.spyOn(console,'error').mockImplementation(() => {});
  io.open.mockImplementation(async (file: string) => ({fd: file==='/' ? 10 : file.endsWith('/tmp') ? 11 : 12,
    stat:async () => ({uid:file==='/' || file.endsWith('/tmp') ? 0 : 1001,
      mode:file==='/' ? 0o755 : file.endsWith('/tmp') ? 0o1777 : 0o700,
      isDirectory:() => true, isSymbolicLink:() => false}), close:async () => {}}));
  io.readdir.mockImplementation(async () => {active++; peak=Math.max(peak,active); try {return [...names];} finally {active--;}});
  io.lstat.mockResolvedValue({isFile:() => true, isSymbolicLink:() => false});
  io.unlink.mockImplementation(async (file: string) => {names=names.filter(n => !file.endsWith('/'+n));});
});
afterEach(() => {vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks();});

describe('FIX3 actual startup caller recovery (in-memory Linux filesystem)', () => {
  it('retries initial readdir EIO and expires captures without a request or restart', async () => {
    io.readdir.mockRejectedValueOnce(Object.assign(new Error('synthetic EIO'),{code:'EIO'}));
    await import('../../../src/lib/import/s2-1-sponsor-retention');
    await flush();
    console.info('FIX3_STARTUP_OBSERVATION',JSON.stringify({timers:vi.getTimerCount(),names,reads:io.readdir.mock.calls.length}));
    expect(names).toEqual([expired,fresh,'unrelated.html']);
    expect(console.error).toHaveBeenCalledWith('S2.1 sponsor capture startup sweep failed');
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1); // A failure must not hot-loop.
    expect(io.readdir).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(hour-1); // bounded retry is at most one hour
    expect(names).toEqual([fresh,'unrelated.html']);
    expect(vi.getTimerCount()).toBe(1);
    expect(peak).toBe(1);
    await vi.advanceTimersByTimeAsync(hour);
    expect(names).toEqual(['unrelated.html']);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('keeps a single bounded timer through repeated startup/periodic failures', async () => {
    io.readdir.mockRejectedValue(Object.assign(new Error('synthetic EIO'),{code:'EIO'}));
    await import('../../../src/lib/import/s2-1-sponsor-retention'); await flush();
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(3*hour);
    expect(io.readdir.mock.calls.length).toBeGreaterThan(1);
    expect(io.readdir.mock.calls.length).toBeLessThanOrEqual(182);
    expect(vi.getTimerCount()).toBe(1);
    expect(names).toEqual([expired,fresh,'unrelated.html']);
  });

  it('coalesces startup and sweeps without overlap, and stop prevents in-flight rescheduling', async () => {
    const retentionModule = await import('../../../src/lib/import/s2-1-sponsor-retention'); await flush();
    vi.clearAllTimers(); io.readdir.mockClear();
    let release!: (value:string[]) => void;
    io.readdir.mockImplementation(() => { active++; peak=Math.max(peak,active); return new Promise<string[]>(resolve => {
      release = value => {active--; resolve(value);};
    }); });
    const store = new retentionModule.SponsorFailureRetention('/tmp/private');
    store.start(); store.start(); const sweep = store.sweep(); await flush();
    expect(io.readdir).toHaveBeenCalledTimes(1);
    store.stop(); release([...names]); await sweep; await flush();
    expect(peak).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(3*hour);
    expect(io.readdir).toHaveBeenCalledTimes(1);
  });

  it('stop cancels the pending retry and prevents an in-flight rejection from restarting it', async () => {
    const retentionModule = await import('../../../src/lib/import/s2-1-sponsor-retention'); await flush(); vi.clearAllTimers();
    io.readdir.mockRejectedValue(Object.assign(new Error('synthetic EIO'),{code:'EIO'}));
    const store = new retentionModule.SponsorFailureRetention('/tmp/private');
    store.start(); await flush(); expect(vi.getTimerCount()).toBe(1);
    store.stop(); expect(vi.getTimerCount()).toBe(0);
    const inFlight = new retentionModule.SponsorFailureRetention('/tmp/private');
    inFlight.start(); inFlight.stop(); await flush();
    expect(vi.getTimerCount()).toBe(0);
    const reads = io.readdir.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3*hour);
    expect(io.readdir).toHaveBeenCalledTimes(reads);
  });
});
