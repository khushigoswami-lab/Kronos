import type { QueryClient } from "@tanstack/react-query";

export class PptNumberingRefreshError extends Error {
  constructor() {
    super("PPT is ready, but slide numbering could not be refreshed. Reload Slide Manager to try again.");
  }
}

/** Read server-owned numbering; never synthesize it from a job's slide keys. */
export async function refreshPptChapterReads(queryClient: QueryClient | undefined, chapterId: string): Promise<void> {
  // The network-only hook also supports consumers without a query cache.
  if (!queryClient) return;
  try {
    await queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] }, { throwOnError: true });
  } catch {
    throw new PptNumberingRefreshError();
  }
}
