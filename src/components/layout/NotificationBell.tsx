"use client";

import { useState, useEffect } from "react";
import { Bell, Loader2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useChapterContext } from "@/contexts/ChapterContext";

interface NotificationRow {
  id: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export function NotificationBell() {
  const [mounted, setMounted] = useState(false);
  const { selectedChapterId: chapterId } = useChapterContext();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["notifications", chapterId],
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/notifications`);
      if (!res.ok) throw new Error("Failed to load notifications");
      const json = (await res.json()) as { data: NotificationRow[] };
      return json.data;
    },
    enabled: mounted && !!chapterId,
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/chapters/${chapterId}/notifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ read: true }),
      });
      if (!res.ok) throw new Error("Failed to mark read");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications", chapterId] });
    },
  });

  if (!mounted) {
    return (
      <Button variant="ghost" size="icon" aria-label="Notifications" className="relative">
        <Bell className="h-5 w-5" aria-hidden="true" />
      </Button>
    );
  }

  const unread = data?.filter((n) => !n.readAt).length ?? 0;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Notifications" className="relative">
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-medium text-destructive-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>Notifications</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {!chapterId && (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">Select a chapter</p>
        )}
        {chapterId && isLoading && (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Loading notifications</span>
          </div>
        )}
        {chapterId && isError && (
          <p className="px-2 py-6 text-center text-sm text-destructive">Failed to load notifications</p>
        )}
        {chapterId && !isLoading && !isError && (data?.length ?? 0) === 0 && (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">No notifications yet</p>
        )}
        {data?.map((n) => (
          <DropdownMenuItem
            key={n.id}
            className="flex flex-col items-start gap-1 whitespace-normal"
            onSelect={() => {
              if (!n.readAt) markRead.mutate(n.id);
            }}
          >
            <span className={n.readAt ? "font-medium text-muted-foreground" : "font-medium"}>
              {n.title}
            </span>
            <span className="text-xs text-muted-foreground">{n.body}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
