import { useQuery } from "@tanstack/react-query";
import type { SlideHealthRow } from "@/lib/ppt/slide-health";

type Resp = { rows: SlideHealthRow[]; rulesBasedCounts: Record<string, unknown> };

export function useSlideHealth() {
  return useQuery<Resp>({
    queryKey: ["ppt", "slide-health"],
    queryFn: async () => {
      const r = await fetch("/api/ppt/slide-health");
      if (!r.ok) throw new Error(`slide-health ${r.status}`);
      return r.json();
    },
    staleTime: 30_000,
  });
}
