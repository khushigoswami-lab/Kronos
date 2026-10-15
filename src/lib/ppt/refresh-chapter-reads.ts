import { QueryObserver, type Query, type QueryClient } from "@tanstack/react-query";

export class PptNumberingRefreshError extends Error {
  constructor() {
    super("PPT is ready, but slide numbering could not be refreshed. Reload Slide Manager to try again.");
  }
}

type Lease = (error?: unknown) => void;
type Attempt = { promise: Promise<unknown> | undefined; generation?: string };
type OwnedRead = {
  leases: Set<Lease>;
  attempt?: Attempt;
  timer: ReturnType<typeof setTimeout>;
  releaseObserver: () => void;
};
// Providers owns the actor/chapter authorization boundary. Never share across clients.
const ownership = new WeakMap<QueryClient, Map<Query, OwnedRead>>();

function acquireRead(client: QueryClient, query: Query, signal: AbortSignal, generation?: string, explicitAdmission = false): Promise<void> {
  let reads = ownership.get(client);
  if (!reads) { reads = new Map(); ownership.set(client, reads); }
  const ownedReads = reads;
  let owned = ownedReads.get(query);
  if (!owned) {
    // Keep the actual read observed while a header lease survives page unmount.
    // Disabled observation never triggers an additional fetch or reconnect.
    const observer = new QueryObserver(client, { ...query.options, queryKey: query.queryKey, enabled: false });
    owned = { leases: new Set(), timer: setTimeout(() => finish(new PptNumberingRefreshError()), 15_000),
      releaseObserver: observer.subscribe(() => {}) };
    ownedReads.set(query, owned);
  }
  const read = owned;
  const cancelOwned = () => {
    if (read.attempt?.promise && query.promise === read.attempt.promise) void query.cancel({ revert: true });
  };
  function retire() {
    clearTimeout(read.timer);
    if (ownedReads.get(query) === read) ownedReads.delete(query);
    read.releaseObserver();
  }
  function finish(error?: unknown) {
    retire();
    if (error) cancelOwned();
    for (const settle of [...read.leases]) settle(error);
  }
  return new Promise<void>((resolve, reject) => {
    const settle: Lease = error => {
      signal.removeEventListener("abort", abort);
      read.leases.delete(settle);
      if (error) reject(error); else resolve();
    };
    const abort = () => {
      settle(new DOMException("Operation aborted", "AbortError"));
      if (!read.leases.size) { retire(); cancelOwned(); }
    };
    read.leases.add(settle);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) { abort(); return; }
    // Resumes can share a validated job's ongoing read. An explicit admission
    // may republish that same job over another deck, so it always needs a read
    // after its own publication barrier. Existing leases keep the same deadline.
    if (!explicitAdmission && generation && read.attempt?.generation === generation && query.state.fetchStatus !== "idle" && query.promise === read.attempt.promise) return;
    const attempt: Attempt = { promise: undefined, generation };
    // Transfer every lease before cancellation; old handlers cannot settle them.
    read.attempt = attempt;
    void query.cancel({ revert: true });
    // Reverting an initial/paused GET can restore its pre-invalidation state.
    query.invalidate();
    const fetched = query.fetch(undefined, { cancelRefetch: false });
    attempt.promise = query.promise;
    // query.fetch alone may resolve reverted cached data on cancel. Require the
    // underlying transport promise AND cache publication by the actual fetch.
    void Promise.all([fetched, attempt.promise]).then(() => {
      if (read.attempt !== attempt || ownedReads.get(query) !== read) return;
      if (query.promise !== attempt.promise) finish(new PptNumberingRefreshError());
      else finish();
    }, () => {
      if (read.attempt === attempt && ownedReads.get(query) === read) finish(new PptNumberingRefreshError());
    });
    if (query.state.fetchStatus === "paused") finish(new PptNumberingRefreshError());
  });
}

/** Read server-owned numbering; never synthesize it from a job's slide keys. */
export async function refreshPptChapterReads(queryClient: QueryClient | undefined, chapterId: string, signal?: AbortSignal, generation?: string, context?: { explicitAdmission: boolean }): Promise<void> {
  if (!queryClient) return;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const requireCurrent = () => {
    if (signal?.aborted) throw new DOMException("Operation aborted", "AbortError");
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    requireCurrent();
    const queryKey = ["slide-definitions", chapterId];
    const invalidated = queryClient.invalidateQueries({ queryKey, refetchType: "none" }, { throwOnError: true });
    requireCurrent();
    const ownedReads = ownership.get(queryClient);
    // Page departure leaves only our disabled observer. Its surviving leases
    // still need a qualified replacement; unowned inactive variants only stale.
    const queries = queryClient.getQueryCache().findAll({ queryKey })
      .filter(query => (query.isActive() && !query.isDisabled()) || !!ownedReads?.get(query)?.leases.size);
    // Admit synchronously after invalidation, before an old transport can finish
    // in a microtask and retire the ownership we must transfer. acquireRead keeps
    // the original observer, leases and 15-second deadline across replacement.
    await Promise.all([invalidated, ...queries.map(query =>
      acquireRead(queryClient, query, controller.signal, generation, context?.explicitAdmission))]);
    requireCurrent();
  } catch {
    requireCurrent();
    throw new PptNumberingRefreshError();
  } finally {
    signal?.removeEventListener("abort", abort);
    // Release this caller's other variants on failure, preserving other leases.
    controller.abort();
  }
}
