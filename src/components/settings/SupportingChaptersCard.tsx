"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter, usePathname, useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Building2, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

type AccessChapter = {
  id: string;
  name: string;
  slug: string;
  status: string;
  kind: "PRIMARY" | "SUPPORTING";
  isActive: boolean;
};

export function SupportingChaptersCard() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const currentSlug = params?.chapterSlug as string | undefined;

  const [chapters, setChapters] = useState<AccessChapter[]>([]);
  const [slugInput, setSlugInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isChapterAdmin = session?.user?.role === "CHAPTER_ADMIN";

  const load = useCallback(async () => {
    if (!isChapterAdmin) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/me/chapter-access");
      if (!res.ok) throw new Error("Failed to load");
      const json = await res.json();
      setChapters(json.data ?? []);
    } catch {
      toast.error("Could not load supporting chapters");
    } finally {
      setLoading(false);
    }
  }, [isChapterAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isChapterAdmin) return null;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const slug = slugInput.trim().toLowerCase();
    if (!slug) return;
    setAdding(true);
    try {
      const res = await fetch("/api/me/chapter-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not add chapter");
        return;
      }
      toast.success(
        json.data?.copiedBniCredentials
          ? `Linked ${json.data?.name ?? slug} (BNI credentials copied from primary)`
          : `Linked ${json.data?.name ?? slug}`,
      );
      setSlugInput("");
      await load();
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(chapterId: string, name: string) {
    setBusyId(chapterId);
    try {
      const wasActive = chapters.find((c) => c.id === chapterId)?.isActive;
      const res = await fetch(`/api/me/chapter-access/${chapterId}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not remove");
        return;
      }
      toast.success(`Removed ${name}`);

      if (wasActive) {
        const home = chapters.find((c) => c.kind === "PRIMARY");
        if (home) {
          await update({ chapterId: home.id });
          const rest = currentSlug
            ? pathname.replace(`/${currentSlug}`, `/${home.slug}`)
            : `/${home.slug}/settings`;
          router.push(rest);
        }
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSwitch(chapter: AccessChapter) {
    if (chapter.isActive) return;
    setBusyId(chapter.id);
    try {
      const res = await fetch("/api/me/chapter-access/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapterId: chapter.id }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Switch failed");
        return;
      }
      await update({ chapterId: chapter.id });
      toast.success(`Switched to ${chapter.name}`);
      if (currentSlug) {
        router.push(pathname.replace(`/${currentSlug}`, `/${chapter.slug}`));
      } else {
        router.push(`/${chapter.slug}/settings`);
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="h-4 w-4 text-primary" />
          Supporting Chapters
        </CardTitle>
        <CardDescription>
          Link another chapter to this login, then switch without a second email.
          Target chapter must be active and must not already have a different chapter admin.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading…
          </div>
        ) : (
          <ul className="space-y-2">
            {chapters.map((ch) => (
              <li
                key={ch.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm truncate">{ch.name}</span>
                    <Badge variant="secondary" className="text-[10px] font-normal">
                      {ch.kind === "PRIMARY" ? "Primary" : "Supporting"}
                    </Badge>
                    {ch.isActive && (
                      <Badge className="text-[10px] font-normal">Active</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">/{ch.slug}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!ch.isActive && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === ch.id}
                      onClick={() => void handleSwitch(ch)}
                    >
                      {busyId === ch.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        "Switch"
                      )}
                    </Button>
                  )}
                  {ch.kind === "SUPPORTING" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      disabled={busyId === ch.id}
                      onClick={() => void handleRemove(ch.id, ch.name)}
                      aria-label={`Remove ${ch.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2 items-end">
          <div className="flex-1 w-full space-y-1.5">
            <Label htmlFor="supporting-slug">Add by chapter slug</Label>
            <Input
              id="supporting-slug"
              placeholder="e.g. poseidon"
              value={slugInput}
              onChange={(e) => setSlugInput(e.target.value)}
              autoComplete="off"
            />
          </div>
          <Button type="submit" disabled={adding || !slugInput.trim()} className="gap-1.5">
            {adding ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Add
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
