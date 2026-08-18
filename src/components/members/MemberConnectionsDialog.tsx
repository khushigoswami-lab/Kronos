"use client";

import { useState, useMemo, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Link2 } from "lucide-react";
import { toast } from "sonner";

interface ConnectionOption {
  id: string;
  name: string;
  company: string;
}

function useMemberConnections(chapterId: string, memberId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["member-connections", chapterId, memberId],
    queryFn: async () => {
      const res = await fetch(
        `/api/chapters/${chapterId}/members/${memberId}/connections`,
      );
      if (!res.ok) throw new Error("Failed to fetch connections");
      return res.json() as Promise<{
        connectedMemberIds: string[];
        connections: ConnectionOption[];
        options: ConnectionOption[];
      }>;
    },
    enabled,
  });
}

export function MemberConnectionsDialog({
  chapterId,
  memberId,
  memberName,
  open,
  onClose,
}: {
  chapterId: string;
  memberId: string;
  memberName: string;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useMemberConnections(chapterId, memberId, open);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (data && open && !initialized) {
      setSelected(new Set(data.connectedMemberIds));
      setInitialized(true);
    }
    if (!open && initialized) {
      setInitialized(false);
      setSearch("");
    }
  }, [data, open, initialized]);

  const filteredOptions = useMemo(() => {
    if (!data) return [];
    const q = search.toLowerCase();
    return data.options.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.company.toLowerCase().includes(q),
    );
  }, [data, search]);

  const saveMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch(
        `/api/chapters/${chapterId}/members/${memberId}/connections`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ connectedMemberIds: ids }),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to save connections");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["member-connections", chapterId, memberId] });
      toast.success("Connections saved");
      onClose();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4" aria-hidden="true" />
            Connections — {memberName}
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <Input
              placeholder="Search members…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9"
            />
            <div className="max-h-64 overflow-y-auto space-y-1 border rounded-md p-2">
              {filteredOptions.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">No members found</p>
              )}
              {filteredOptions.map((o) => (
                <label
                  key={o.id}
                  className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-accent cursor-pointer"
                >
                  <Checkbox
                    checked={selected.has(o.id)}
                    onCheckedChange={() => toggle(o.id)}
                  />
                  <span className="text-sm">
                    {o.name}
                    <span className="text-muted-foreground ml-1">· {o.company}</span>
                  </span>
                </label>
              ))}
            </div>
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={() => saveMutation.mutate([...selected])}
            disabled={saveMutation.isPending || isLoading}
          >
            {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            Save ({selected.size})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
