"use client";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
export function OverdueBanner() {
  const { data: session } = useSession();
  const { selectedChapter } = useChapterContext();
  const chapterId = selectedChapter?.id;
  const { data } = useQuery({ queryKey: ["module-renewal", session?.user?.id, chapterId], enabled: !!chapterId && !!session?.user?.id, queryFn: async () => { const response = await fetch(`/api/chapters/${chapterId}/plan-keys`); if (!response.ok) return null; return response.json(); } });
  const due = (data?.data?.modules ?? []).filter((m: { state: string }) => ["GRACE", "EXPIRED"].includes(m.state));
  if (!due.length || !selectedChapter) return null;
  return <div role="status" className="rounded-md border p-3 text-sm">Renewal due: {due.map((m: { key: string }) => m.key).join(", ")}. <Link className="underline" href={`/${selectedChapter.slug}/billing`}>Review module renewal</Link></div>;
}
export default OverdueBanner;
