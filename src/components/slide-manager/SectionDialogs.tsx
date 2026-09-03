"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertCircle, Trash2, FolderPlus, Edit3, Loader2 } from "lucide-react";

interface AddSectionDialogProps {
  open: boolean;
  onClose: () => void;
  existingSections: string[];
  onAdd: (name: string, insertAfter?: string) => Promise<void>;
  isPending: boolean;
}

export function AddSectionDialog({
  open,
  onClose,
  existingSections,
  onAdd,
  isPending,
}: AddSectionDialogProps) {
  const [name, setName] = useState("");
  const [placement, setPlacement] = useState<string>("end");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    let insertAfter: string | undefined = undefined;
    if (placement === "start") {
      // Handled in backend or by passing special placement
      insertAfter = undefined;
    } else if (placement !== "end") {
      insertAfter = placement;
    }

    await onAdd(trimmed, insertAfter);
    setName("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderPlus className="h-5 w-5 text-red-600" />
              <span>Add Presentation Section</span>
            </DialogTitle>
            <DialogDescription>
              Create a new section in your chapter's meeting slide flow.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="section-name">Section Name</Label>
              <Input
                id="section-name"
                placeholder="e.g. Featured Speaker, Special Awards"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="section-placement">Place In Flow</Label>
              <Select value={placement} onValueChange={setPlacement}>
                <SelectTrigger id="section-placement">
                  <SelectValue placeholder="Select position in flow" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="end">At End of Presentation</SelectItem>
                  {existingSections.map((sec) => (
                    <SelectItem key={sec} value={sec}>
                      After "{sec}"
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || isPending} className="bg-red-600 hover:bg-red-700 text-white">
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Add Section
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface RenameSectionDialogProps {
  open: boolean;
  onClose: () => void;
  currentName: string;
  onRename: (oldName: string, newName: string) => Promise<void>;
  isPending: boolean;
}

export function RenameSectionDialog({
  open,
  onClose,
  currentName,
  onRename,
  isPending,
}: RenameSectionDialogProps) {
  const [name, setName] = useState(currentName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed === currentName) {
      onClose();
      return;
    }
    await onRename(currentName, trimmed);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit3 className="h-5 w-5 text-red-600" />
              <span>Rename Section</span>
            </DialogTitle>
            <DialogDescription>
              All slides currently in "{currentName}" will automatically move to the new section name.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 py-1">
            <Label htmlFor="rename-section-name">New Section Name</Label>
            <Input
              id="rename-section-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || name.trim() === currentName || isPending} className="bg-red-600 hover:bg-red-700 text-white">
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Name
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface DeleteSectionDialogProps {
  open: boolean;
  onClose: () => void;
  sectionName: string;
  slidesCount: number;
  onDelete: (name: string) => Promise<void>;
  isPending: boolean;
}

export function DeleteSectionDialog({
  open,
  onClose,
  sectionName,
  slidesCount,
  onDelete,
  isPending,
}: DeleteSectionDialogProps) {
  const hasSlides = slidesCount > 0;

  const handleDelete = async () => {
    if (hasSlides) return;
    await onDelete(sectionName);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" />
            <span>Delete Section</span>
          </DialogTitle>
          <DialogDescription>
            Are you sure you want to remove the section <strong>"{sectionName}"</strong>?
          </DialogDescription>
        </DialogHeader>

        {hasSlides ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 space-y-2">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-semibold text-sm">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Cannot delete section with slides</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              This section currently contains <strong>{slidesCount} slide{slidesCount === 1 ? "" : "s"}</strong>. 
              To delete this section, you must first move its slides to another section (using the <em>Move to section…</em> menu or drag-and-drop).
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            This section is empty and can safely be deleted. It will be removed from your meeting presentation flow.
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
            {hasSlides ? "Got it" : "Cancel"}
          </Button>
          {!hasSlides && (
            <Button
              type="button"
              variant="destructive"
              disabled={isPending}
              onClick={handleDelete}
            >
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete Section
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
