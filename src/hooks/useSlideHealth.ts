import { useQuery } from "@tanstack/react-query";
import type { SlideHealthRow } from "@/lib/ppt/slide-health";

type Resp = { rows: SlideHealthRow[]; rulesBasedCounts: Record<string, unknown> };

export function useSlideHealth(chapterId?: string | null) {
  return useQuery<Resp>({
    queryKey: ["ppt", "slide-health", chapterId ?? null],
    enabled: Boolean(chapterId),
    queryFn: async () => {
      const qs = chapterId
        ? `?chapterId=${encodeURIComponent(chapterId)}`
        : "";
      const r = await fetch(`/api/ppt/slide-health${qs}`);
      if (!r.ok) throw new Error(`slide-health ${r.status}`);
      return r.json();
    },
    staleTime: 30_000,
  });
}
