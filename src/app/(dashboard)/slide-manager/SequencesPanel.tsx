"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

interface PptSequence {
  id: string;
  name: string;
  deckType: string;
  orderedSlideDefinitionIds: string[];
}

export function SequencesPanel({
  chapterId,
  enabledSlideIds,
}: {
  chapterId: string | null;
  enabledSlideIds: string[];
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["ppt-sequences", chapterId],
    enabled: !!chapterId,
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/ppt-sequences`);
      if (!res.ok) throw new Error("Failed to load sequences");
      return res.json() as Promise<{ data: PptSequence[] }>;
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/ppt-sequences`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          orderedSlideDefinitionIds: enabledSlideIds,
        }),
      });
      if (!res.ok) throw new Error("Failed to save sequence");
      return res.json();
    },
    onSuccess: () => {
      setName("");
      queryClient.invalidateQueries({ queryKey: ["ppt-sequences", chapterId] });
      toast.success("Sequence saved");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const remove = useMutation({
    mutationFn: async (sequenceId: string) => {
      const res = await fetch(`/api/chapters/${chapterId}/ppt-sequences/${sequenceId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete sequence");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ppt-sequences", chapterId] });
    },
  });

  if (!chapterId) return null;

  return (
    <div className="rounded-md border p-3 space-y-2">
      <p className="text-sm font-medium">Named sequences</p>
      <p className="text-xs text-muted-foreground">
        Save the current enabled slide order, then pick it when generating a deck.
      </p>
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex-1 space-y-1">
          <Label htmlFor="sequence-name" className="text-xs text-muted-foreground">
            Sequence name
          </Label>
          <Input
            id="sequence-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Wednesday opener"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="sm:self-end"
          disabled={!name.trim() || create.isPending || enabledSlideIds.length === 0}
          onClick={() => create.mutate()}
        >
          Save current order
        </Button>
      </div>
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading sequences…</p>
      ) : (
        <ul className="space-y-1">
          {(data?.data ?? []).length === 0 && (
            <li className="text-xs text-muted-foreground">No saved sequences yet.</li>
          )}
          {(data?.data ?? []).map((seq) => (
            <li key={seq.id} className="flex items-center justify-between text-sm gap-2">
              <span>
                {seq.name}{" "}
                <span className="text-xs text-muted-foreground">
                  ({seq.orderedSlideDefinitionIds.length} slides)
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => remove.mutate(seq.id)}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
