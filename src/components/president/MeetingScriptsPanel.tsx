"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Loader2, Plus, Pencil, Trash2, FileText } from "lucide-react";
import { toast } from "sonner";
import {
  useMeetingScripts,
  useCreateMeetingScript,
  useUpdateMeetingScript,
  useDeleteMeetingScript,
  type MeetingScript,
} from "@/hooks/usePresidentDashboard";

function ScriptDialog({
  open,
  script,
  onClose,
  onSave,
  isPending,
}: {
  open: boolean;
  script: MeetingScript | null;
  onClose: () => void;
  onSave: (data: { title: string; content: string }) => void;
  isPending: boolean;
}) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  useEffect(() => {
    if (open) {
      setTitle(script?.title ?? "");
      setContent(script?.content ?? "");
    }
  }, [open, script]);

  const handleSubmit = () => {
    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    if (!trimmedTitle) {
      toast.error("Give the script a title");
      return;
    }
    if (!trimmedContent) {
      toast.error("Write the script content");
      return;
    }
    onSave({ title: trimmedTitle, content: trimmedContent });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{script ? "Edit Script" : "New Meeting Script"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="script-title">Title</Label>
            <Input
              id="script-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Opening — Welcome & Announcements"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="script-content">Script</Label>
            <Textarea
              id="script-content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write the meeting script here…"
              rows={10}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />}
            {script ? "Save Changes" : "Save Script"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function MeetingScriptsPanel({ chapterId }: { chapterId: string }) {
  const { data, isLoading, isError } = useMeetingScripts(chapterId);
  const createScript = useCreateMeetingScript(chapterId);
  const updateScript = useUpdateMeetingScript(chapterId);
  const deleteScript = useDeleteMeetingScript(chapterId);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingScript, setEditingScript] = useState<MeetingScript | null>(null);

  const openCreate = () => {
    setEditingScript(null);
    setDialogOpen(true);
  };

  const openEdit = (script: MeetingScript) => {
    setEditingScript(script);
    setDialogOpen(true);
  };

  const handleSave = async (data: { title: string; content: string }) => {
    try {
      if (editingScript) {
        await updateScript.mutateAsync({ scriptId: editingScript.id, data });
        toast.success("Script saved");
      } else {
        await createScript.mutateAsync(data);
        toast.success("Script saved");
      }
      setDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save script");
    }
  };

  const handleDelete = async (scriptId: string) => {
    try {
      await deleteScript.mutateAsync(scriptId);
      toast.success("Script deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete script");
    }
  };

  const scripts = data?.data ?? [];

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Meeting Scripts</CardTitle>
            <CardDescription>
              Save scripts once and reuse them every meeting.
            </CardDescription>
          </div>
          <Button size="sm" onClick={openCreate} className="gap-1.5">
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Script
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        )}
        {isError && (
          <p className="text-sm text-destructive py-6 text-center" role="alert">
            Could not load scripts. Try refreshing the page.
          </p>
        )}
        {!isLoading && !isError && scripts.length === 0 && (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <FileText className="h-8 w-8 mb-2 opacity-50" aria-hidden="true" />
            <p className="text-sm">No scripts yet. Save your first one to reuse it later.</p>
          </div>
        )}
        {scripts.map((script) => (
          <div
            key={script.id}
            className="group flex items-start justify-between gap-3 rounded-md border border-border/60 px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{script.title}</p>
              <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                {script.content}
              </p>
              <p className="text-[11px] text-muted-foreground/70 mt-1">
                Updated {new Date(script.updatedAt).toLocaleDateString()}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => openEdit(script)}
                aria-label={`Edit ${script.title}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={() => handleDelete(script.id)}
                aria-label={`Delete ${script.title}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        ))}

        <ScriptDialog
          open={dialogOpen}
          script={editingScript}
          onClose={() => setDialogOpen(false)}
          onSave={handleSave}
          isPending={createScript.isPending || updateScript.isPending}
        />
      </CardContent>
    </Card>
  );
}
