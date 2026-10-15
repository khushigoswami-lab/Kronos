import type { Query, QueryClient } from "@tanstack/react-query";

export class PptNumberingRefreshError extends Error {
  constructor() {
    super("PPT is ready, but slide numbering could not be refreshed. Reload Slide Manager to try again.");
  }
}

/** Read server-owned numbering; never synthesize it from a job's slide keys. */
export async function refreshPptChapterReads(queryClient: QueryClient | undefined, chapterId: string, signal?: AbortSignal): Promise<void> {
  // The network-only hook also supports consumers without a query cache.
  if (!queryClient) return;
  const requireCurrent = () => {
    if (signal?.aborted) throw new DOMException("Operation aborted", "AbortError");
  };
  const reads = new Map<Query, Promise<unknown> | undefined>();
  try {
    requireCurrent();
    const queryKey = ["slide-definitions", chapterId];
    // cancelRefetch alone deduplicates an initial fetch with no cached data.
    await queryClient.cancelQueries({ queryKey, type: "active" });
    requireCurrent();
    await queryClient.invalidateQueries({ queryKey, refetchType: "none" }, { throwOnError: true });
    requireCurrent();
    await Promise.all(queryClient.getQueryCache().findAll({ queryKey, type: "active" })
      .filter(query => !query.isDisabled())
      .map(query => {
        requireCurrent();
        // Await the actual fetch promise: refetchQueries resolves paused reads.
        const fetched = query.fetch(undefined, { cancelRefetch: true });
        // query.fetch can resolve reverted cached data on cancellation. Its
        // underlying request must also complete, rather than be canceled.
        const pending = Promise.all([fetched, query.promise]);
        reads.set(query, query.promise);
        return new Promise<void>((resolve, reject) => {
          const finish = (error?: unknown) => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", abort);
            reads.delete(query);
            if (error) reject(error); else resolve();
          };
          const stop = (error: Error) => {
            if (query.promise === reads.get(query)) void query.cancel({ revert: true });
            finish(error);
          };
          const abort = () => stop(new DOMException("Operation aborted", "AbortError"));
          const timer = setTimeout(() => stop(new PptNumberingRefreshError()), 15_000);
          signal?.addEventListener("abort", abort, { once: true });
          pending.then(() => finish(), error => finish(error));
          // A paused read did not run its transport. Fail safely; normal query
          // reconnect behavior can refresh the still-stale cache without a build.
          if (signal?.aborted) abort();
          else if (query.state.fetchStatus === "paused") stop(new PptNumberingRefreshError());
        });
      }));
    requireCurrent();
  } catch {
    // Do not cancel a newer request that superseded one of this operation's reads.
    for (const [query, pending] of reads) {
      if (query.promise === pending) void query.cancel({ revert: true });
    }
    requireCurrent();
    throw new PptNumberingRefreshError();
  }
}
