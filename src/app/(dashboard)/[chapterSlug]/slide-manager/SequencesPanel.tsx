"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pptSequencesQueryKey, usePptSequences } from "@/hooks/usePptSequences";
import { toast } from "sonner";

export function SequencesPanel({
  chapterId,
  slides,
}: {
  chapterId: string | null;
  /** Every slide definition in display order, enabled or not. */
  slides: { id: string; isEnabled: boolean }[];
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const { sequences, isLoading } = usePptSequences(chapterId);
  const enabledById = new Map(slides.map((slide) => [slide.id, slide.isEnabled]));

  const create = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/ppt-sequences`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          orderedSlideDefinitionIds: slides.map((slide) => slide.id),
        }),
      });
      if (!res.ok) throw new Error("Failed to save sequence");
      return res.json();
    },
    onSuccess: () => {
      setName("");
      queryClient.invalidateQueries({ queryKey: pptSequencesQueryKey(chapterId) });
      toast.success("Sequence saved");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const makeDefault = useMutation({
    mutationFn: async (sequenceId: string) => {
      const res = await fetch(`/api/chapters/${chapterId}/ppt-sequences/${sequenceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      });
      if (!res.ok) throw new Error("Failed to set default deck");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pptSequencesQueryKey(chapterId) });
      toast.success("Default deck updated");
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
      queryClient.invalidateQueries({ queryKey: pptSequencesQueryKey(chapterId) });
    },
  });

  if (!chapterId) return null;

  return (
    <div className="rounded-md border p-3 space-y-2">
      <p className="text-sm font-medium">Saved decks</p>
      <p className="text-xs text-muted-foreground">
        Saves the slide order. Disabled slides stay skipped until you enable them. Pick a saved deck when generating.
      </p>
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex-1 space-y-1">
          <Label htmlFor="sequence-name" className="text-xs text-muted-foreground">
            Deck name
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
          disabled={!name.trim() || create.isPending || slides.length === 0}
          onClick={() => create.mutate()}
        >
          Save current order
        </Button>
      </div>
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading sequences…</p>
      ) : (
        <ul className="space-y-1">
          {sequences.length === 0 && (
            <li className="text-xs text-muted-foreground">No saved decks yet.</li>
          )}
          {sequences.map((seq) => {
            const enabledCount = seq.orderedSlideDefinitionIds.filter(
              (slideId) => enabledById.get(slideId) === true,
            ).length;
            return (
              <li key={seq.id} className="flex items-center justify-between text-sm gap-2">
                <span className="flex items-center gap-2 flex-wrap">
                  {seq.name}
                  {seq.isDefault && <Badge variant="secondary">Default</Badge>}
                  <span className="text-xs text-muted-foreground">
                    {seq.orderedSlideDefinitionIds.length} slides, {enabledCount} enabled
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  {!seq.isDefault && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={makeDefault.isPending}
                      onClick={() => makeDefault.mutate(seq.id)}
                    >
                      Make default
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => remove.mutate(seq.id)}
                  >
                    Delete
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
