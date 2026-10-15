import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: mocks.transaction },
}));

import { cacheDeckNumberingIfNewer, recordDeckNumberingDefinitions, reserveDeckNumberingSelection } from "../numbering";

const CHAPTER_ID = "chapter-1";
const OLDER_JOB_ID = "11111111-1111-4111-8111-111111111111";
const NEWER_JOB_ID = "22222222-2222-4222-8222-222222222222";

function numbering(overrides: Record<string, unknown> = {}) {
  return {
    chapterId: CHAPTER_ID,
    jobId: NEWER_JOB_ID,
    slideKeys: ["opening", null, "closing"],
    slidesCount: 3,
    generatedAt: "2026-08-26T10:00:00.000Z",
    ...overrides,
  };
}

function installTransaction(existing: unknown) {
  const events: string[] = [];
  const update = vi.fn(async ({ data }: { data: { lastDeckNumbering: unknown } }) => {
    events.push("update");
    return data;
  });
  const tx = {
    $queryRaw: vi.fn(async () => {
      events.push("lock");
      return [{ id: CHAPTER_ID }];
    }),
    chapter: {
      findUnique: vi.fn(async () => {
        events.push("read");
        return { lastDeckNumbering: existing };
      }),
      update,
    },
  };
  mocks.transaction.mockImplementation(async (callback) => {
    events.push("begin");
    const result = await callback(tx);
    events.push("commit");
    return result;
  });
  return { events, tx, update };
}

function installLockedState(initial: unknown = null) {
  let stored = initial;
  let tail = Promise.resolve();
  mocks.transaction.mockImplementation(async callback => {
    const previous = tail;
    let release!: () => void;
    tail = new Promise<void>(resolve => { release = resolve; });
    try { return await callback({
      $queryRaw: async () => { await previous; return [{ id: CHAPTER_ID }]; },
      chapter: {
        findUnique: async () => ({ lastDeckNumbering: stored }),
        update: async ({ data }: { data: { lastDeckNumbering: unknown } }) => {
          stored = structuredClone(data.lastDeckNumbering);
        },
      },
    }); } finally { release(); }
  });
  return () => stored;
}

describe("cacheDeckNumberingIfNewer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reserves strictly increasing versions and distinct tokens while preserving the last successful cache", async () => {
    const existing = numbering();
    const getStored = installLockedState(existing);
    const [a, b] = await Promise.all([reserveDeckNumberingSelection(CHAPTER_ID), reserveDeckNumberingSelection(CHAPTER_ID)]);
    expect(a).toMatchObject({ version: 1 }); expect(b).toMatchObject({ version: 2 });
    expect(a!.token).not.toBe(b!.token);
    expect(getStored()).toMatchObject({ ...existing, numberingSelection: b });
  });

  it("fences delayed bindings and publications even when the earlier artifact has a later completion", async () => {
    const getStored = installLockedState();
    const a = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    const b = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [], b);
    expect(await recordDeckNumberingDefinitions(CHAPTER_ID, OLDER_JOB_ID, [{ slideKey: "old", section: "Opening" }], a)).toBe(false);
    expect(await cacheDeckNumberingIfNewer(numbering(), { selection: b })).toBe(true);
    expect(await cacheDeckNumberingIfNewer(numbering({ jobId: OLDER_JOB_ID, generatedAt: "2026-08-26T11:00:00.000Z" }), { selection: a })).toBe(false);
    expect(getStored()).toMatchObject({ jobId: NEWER_JOB_ID, enabledDefinitions: [], numberingSelection: { ...b, jobId: NEWER_JOB_ID } });
  });

  it("requires both version and token to bind a reserved selection", async () => {
    const getStored = installLockedState();
    const a = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    expect(await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [], { ...a, version: a.version + 1 })).toBe(false);
    expect(await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [], { ...a, token: OLDER_JOB_ID })).toBe(false);
    expect(getStored()).not.toHaveProperty("pendingDefinitionSnapshots");
  });

  it("rejects explicit publication before its reservation is bound to the admitted job", async () => {
    const getStored = installLockedState();
    const a = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    expect(await cacheDeckNumberingIfNewer(numbering(), { selection: a })).toBe(false);
    expect(getStored()).not.toHaveProperty("slideKeys");
  });

  it("rejects tokenless legacy writers after a selection has been reserved", async () => {
    const getStored = installLockedState();
    const a = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [], a);
    expect(await cacheDeckNumberingIfNewer(numbering())).toBe(false);
    expect(await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [{ slideKey: "wrong", section: "Opening" }])).toBe(false);
    expect(getStored()).not.toHaveProperty("slideKeys");
  });

  it("clones submitted definitions and retains the exact-job snapshot across re-selection and repeated polls", async () => {
    const getStored = installLockedState();
    const a = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    const definitions = [{ slideKey: "empty", section: "Opening" }];
    const recording = recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, definitions, a);
    definitions[0].section = "Mutated";
    await recording;
    await cacheDeckNumberingIfNewer(numbering(), { selection: a });
    const b = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [{ slideKey: "wrong", section: "Closing" }], b);
    expect(await cacheDeckNumberingIfNewer(numbering(), { selection: b })).toBe(true);
    expect(await cacheDeckNumberingIfNewer(numbering(), { pollToken: b.token })).toBe(false);
    expect(getStored()).toMatchObject({ enabledDefinitions: [{ slideKey: "empty", section: "Opening" }],
      generatedAt: "2026-08-26T10:00:00.000Z", numberingSelection: { ...b, jobId: NEWER_JOB_ID } });
  });

  it("keeps a later reserved selection fenced from polls throughout its unbound admission window", async () => {
    const getStored = installLockedState();
    const a = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [], a);
    await cacheDeckNumberingIfNewer(numbering(), { selection: a });
    const b = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    expect(await cacheDeckNumberingIfNewer(numbering({ generatedAt: "2026-08-26T11:00:00.000Z" }), { pollToken: b.token })).toBe(false);
    expect(getStored()).toMatchObject({ generatedAt: "2026-08-26T10:00:00.000Z", numberingSelection: b });
  });

  it("fences the first unbound reservation even when an unrelated READY job completed later", async () => {
    const previous = numbering({ jobId: OLDER_JOB_ID });
    const getStored = installLockedState(previous);
    const selection = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    expect(await cacheDeckNumberingIfNewer(numbering({ generatedAt: "2026-08-26T11:00:00.000Z" }),
      { pollToken: selection.token })).toBe(false);
    expect(getStored()).toEqual({ ...previous, numberingSelection: selection });
  });

  it("cannot rebind a verified admission token to another job", async () => {
    const getStored = installLockedState();
    const selection = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    expect(await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [], selection)).toBe(true);
    const bound = structuredClone(getStored());
    expect(await recordDeckNumberingDefinitions(CHAPTER_ID, OLDER_JOB_ID, [], selection)).toBe(false);
    expect(getStored()).toEqual(bound);
  });

  it.each([true, false])("serializes an old poll against a new selection (reservation acquires lock first: %s)", async reserveFirst => {
    const getStored = installLockedState();
    const a = (await reserveDeckNumberingSelection(CHAPTER_ID))!;
    await recordDeckNumberingDefinitions(CHAPTER_ID, OLDER_JOB_ID, [{ slideKey: "a", section: "Opening" }], a);
    await cacheDeckNumberingIfNewer(numbering({ jobId: OLDER_JOB_ID }), { selection: a });
    const poll = () => cacheDeckNumberingIfNewer(numbering({ jobId: OLDER_JOB_ID,
      generatedAt: "2026-08-26T11:00:00.000Z" }), { pollToken: a.token });
    const reserve = () => reserveDeckNumberingSelection(CHAPTER_ID);
    const [reservation, polled] = reserveFirst
      ? await Promise.all([reserve(), poll()])
      : await Promise.all([poll(), reserve()]).then(([p, r]) => [r, p] as const);
    expect(polled).toBe(!reserveFirst);
    await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, [], reservation!);
    // New explicit selection wins even when its artifact completed earlier.
    expect(await cacheDeckNumberingIfNewer(numbering({ generatedAt: "2026-08-26T09:00:00.000Z" }), { selection: reservation! })).toBe(true);
    expect(getStored()).toMatchObject({ jobId: NEWER_JOB_ID, enabledDefinitions: [], generatedAt: "2026-08-26T09:00:00.000Z" });
  });

  it.each(["corrupt", "exhausted"])("fails closed for %s selection metadata without changing the last successful deck", async kind => {
    const existing = { ...numbering(), numberingSelection: { version: kind === "corrupt" ? 0 : Number.MAX_SAFE_INTEGER, token: OLDER_JOB_ID } };
    const getStored = installLockedState(existing);
    await expect(reserveDeckNumberingSelection(CHAPTER_ID)).rejects.toThrow();
    if (kind === "corrupt") expect(await cacheDeckNumberingIfNewer(numbering(), { pollToken: null })).toBe(false);
    expect(getStored()).toEqual(existing);
  });

  it("records queued inputs under the chapter lock without replacing the last successful deck", async () => {
    const existing = { ...numbering(), jobId: OLDER_JOB_ID };
    const { events, update } = installTransaction(existing);
    await expect(recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID,
      [{ slideKey: "empty", section: "Roles" }])).resolves.toBe(true);
    expect(events).toEqual(["begin", "lock", "read", "update", "commit"]);
    expect(update.mock.calls[0][0].data.lastDeckNumbering).toEqual({ ...existing,
      pendingDefinitionSnapshots: { [NEWER_JOB_ID]: [{ slideKey: "empty", section: "Roles" }] } });
  });

  it("consumes only the completing job's inputs, keeping another in-flight snapshot", async () => {
    const { update } = installTransaction({ pendingDefinitionSnapshots: {
      [OLDER_JOB_ID]: [{ slideKey: "old", section: "Opening" }],
      [NEWER_JOB_ID]: [{ slideKey: "empty", section: "Roles" }],
    } });
    await expect(cacheDeckNumberingIfNewer(numbering())).resolves.toBe(true);
    expect(update.mock.calls[0][0].data.lastDeckNumbering).toEqual({
      jobId: NEWER_JOB_ID, slideKeys: ["opening", null, "closing"], slidesCount: 3,
      generatedAt: "2026-08-26T10:00:00.000Z",
      enabledDefinitions: [{ slideKey: "empty", section: "Roles" }],
      pendingDefinitionSnapshots: { [OLDER_JOB_ID]: [{ slideKey: "old", section: "Opening" }] },
    });
  });

  it("bounds abandoned input snapshots while retaining the newly admitted one", async () => {
    const pending = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [
      `aaaaaaaa-aaaa-4aaa-8aaa-${i.toString().padStart(12, "0")}`,
      [{ slideKey: `slide_${i}`, section: "Opening" }],
    ]));
    const { update } = installTransaction({ pendingDefinitionSnapshots: pending });
    await recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID, []);
    const saved = update.mock.calls[0][0].data.lastDeckNumbering as {
      pendingDefinitionSnapshots: Record<string, unknown>;
    };
    expect(Object.keys(saved.pendingDefinitionSnapshots)).toHaveLength(32);
    expect(saved.pendingDefinitionSnapshots["aaaaaaaa-aaaa-4aaa-8aaa-000000000000"]).toBeUndefined();
    expect(saved.pendingDefinitionSnapshots[NEWER_JOB_ID]).toEqual([]);
  });

  it.each([null, [{ slideKey: "a" }], [{ slideKey: "a", section: "Opening" }, { slideKey: "a", section: "Closing" }]])(
    "rejects malformed snapshots before opening a transaction: %j", async snapshot => {
      await expect(recordDeckNumberingDefinitions(CHAPTER_ID, NEWER_JOB_ID,
        snapshot as never)).rejects.toThrow(TypeError);
      expect(mocks.transaction).not.toHaveBeenCalled();
    },
  );

  it("locks the chapter row before reading and updates inside one transaction", async () => {
    const { events, tx, update } = installTransaction(null);

    await expect(cacheDeckNumberingIfNewer(numbering())).resolves.toBe(true);

    expect(events).toEqual(["begin", "lock", "read", "update", "commit"]);
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    const [queryParts, chapterId] = tx.$queryRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
      string,
    ];
    expect(Array.from(queryParts).join("?")).toContain("FOR UPDATE");
    expect(chapterId).toBe(CHAPTER_ID);
    expect(update).toHaveBeenCalledWith({
      where: { id: CHAPTER_ID },
      data: {
        lastDeckNumbering: {
          jobId: NEWER_JOB_ID,
          slideKeys: ["opening", null, "closing"],
          slidesCount: 3,
          generatedAt: "2026-08-26T10:00:00.000Z",
        },
      },
    });
  });

  it("lets newer data replace a valid older cache", async () => {
    const { update } = installTransaction({
      jobId: OLDER_JOB_ID,
      slideKeys: ["old"],
      slidesCount: 1,
      generatedAt: "2026-08-26T09:00:00.000Z",
    });

    await expect(cacheDeckNumberingIfNewer(numbering())).resolves.toBe(true);
    expect(update).toHaveBeenCalledOnce();
  });

  it.each([
    ["older", "2026-08-26T08:00:00.000Z"],
    ["equal but different", "2026-08-26T10:00:00.000Z"],
  ])("does not let an %s job overwrite valid newer numbering", async (_name, generatedAt) => {
    const { update } = installTransaction({
      jobId: NEWER_JOB_ID,
      slideKeys: ["newest"],
      slidesCount: 1,
      generatedAt: "2026-08-26T10:00:00.000Z",
    });

    await expect(
      cacheDeckNumberingIfNewer(
        numbering({ jobId: OLDER_JOB_ID, generatedAt }),
      ),
    ).resolves.toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it("preserves a newer valid legacy cache that predates job IDs", async () => {
    const { update } = installTransaction({
      slideKeys: ["legacy-newest"],
      slidesCount: 1,
      generatedAt: "2026-08-26T11:00:00.000Z",
    });

    await expect(cacheDeckNumberingIfNewer(numbering())).resolves.toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid timestamp", { jobId: OLDER_JOB_ID, slideKeys: ["old"], slidesCount: 1, generatedAt: "not-a-date" }],
    ["invalid slide keys", { jobId: OLDER_JOB_ID, slideKeys: [false], slidesCount: 1, generatedAt: "2026-08-26T11:00:00.000Z" }],
    ["invalid count", { jobId: OLDER_JOB_ID, slideKeys: ["old"], slidesCount: -1, generatedAt: "2026-08-26T11:00:00.000Z" }],
    ["mismatched count", { jobId: OLDER_JOB_ID, slideKeys: ["old"], slidesCount: 2, generatedAt: "2026-08-26T11:00:00.000Z" }],
  ])("replaces an existing cache with %s instead of trusting it", async (_name, existing) => {
    const { update } = installTransaction(existing);

    await expect(cacheDeckNumberingIfNewer(numbering())).resolves.toBe(true);
    expect(update).toHaveBeenCalledOnce();
  });

  it.each([
    ["invalid timestamp", { generatedAt: "not-a-date" }],
    ["invalid slide keys", { slideKeys: [false] }],
    ["invalid count", { slidesCount: -1 }],
    ["mismatched count", { slidesCount: 2 }],
    ["invalid job UUID", { jobId: "../../job" }],
  ])("rejects input with %s before opening a transaction", async (_name, overrides) => {
    await expect(
      cacheDeckNumberingIfNewer(numbering(overrides)),
    ).rejects.toThrow(TypeError);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("serializes concurrent transactions so a delayed older poll cannot win", async () => {
    let stored: unknown = null;
    let lockTail = Promise.resolve();
    const transactionEvents: string[] = [];

    mocks.transaction.mockImplementation(async (callback) => {
      let releaseLock!: () => void;
      const previousLock = lockTail;
      lockTail = new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
      const tx = {
        $queryRaw: vi.fn(async () => {
          await previousLock;
          transactionEvents.push("lock");
          return [{ id: CHAPTER_ID }];
        }),
        chapter: {
          findUnique: vi.fn(async () => {
            transactionEvents.push("read");
            return { lastDeckNumbering: stored };
          }),
          update: vi.fn(async ({ data }: { data: { lastDeckNumbering: unknown } }) => {
            transactionEvents.push("update");
            stored = data.lastDeckNumbering;
          }),
        },
      };
      try {
        return await callback(tx);
      } finally {
        releaseLock();
      }
    });

    const newer = cacheDeckNumberingIfNewer(numbering());
    const delayedOlder = cacheDeckNumberingIfNewer(
      numbering({
        jobId: OLDER_JOB_ID,
        slideKeys: ["old"],
        slidesCount: 1,
        generatedAt: "2026-08-26T09:00:00.000Z",
      }),
    );

    await expect(Promise.all([newer, delayedOlder])).resolves.toEqual([true, false]);
    expect(stored).toMatchObject({
      jobId: NEWER_JOB_ID,
      generatedAt: "2026-08-26T10:00:00.000Z",
    });
    expect(transactionEvents).toEqual([
      "lock", "read", "update",
      "lock", "read",
    ]);
  });
});
