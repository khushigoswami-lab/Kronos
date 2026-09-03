"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CheckCircle2, GripVertical, ImagePlus, Loader2, Plus, Trash2 } from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import type { FieldProps, PersonItem } from "./types";
import { uploadFile } from "./upload";

const DEFAULT_MAX = 8;
const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

interface SortablePersonRowProps {
  rowId: string;
  index: number;
  person: PersonItem;
  disabled?: boolean;
  chapterId: string;
  slideId: string;
  fieldKey: string;
  onUpdate: (i: number, patch: Partial<PersonItem>) => void;
  onRemove: (i: number) => void;
}

function SortablePersonRow({
  rowId,
  index,
  person,
  disabled,
  chapterId,
  slideId,
  fieldKey,
  onUpdate,
  onRemove,
}: SortablePersonRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: rowId });
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const triggerPicker = () => {
    if (disabled || busy) return;
    inputRef.current?.click();
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    setPhotoError(null);
    try {
      const result = await uploadFile({
        chapterId,
        slideId,
        // Stable per-row id so cleanup can identify orphans regardless of reorder
        fieldKey: `${fieldKey}-${person._rowId}-photo`,
        file,
      });
      onUpdate(index, { photo: result.fileUrl });
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex flex-col gap-2 rounded-md border bg-card p-2",
        isDragging && "opacity-50 shadow-lg ring-2 ring-primary z-10"
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Reorder person ${index + 1}`}
          className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground touch-none flex items-center justify-center min-h-[44px] min-w-[24px] sm:min-h-0 sm:min-w-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          disabled={disabled}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </button>

        {person.photo ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={person.photo}
            alt={person.name || `Person ${index + 1}`}
            className="h-10 w-10 rounded-full object-cover border border-border shrink-0"
          />
        ) : (
          <div
            className="h-10 w-10 rounded-full bg-muted flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <ImagePlus className="h-4 w-4 text-muted-foreground" />
          </div>
        )}

        <Input
          value={person.name}
          placeholder="Name"
          disabled={disabled}
          aria-label={`Person ${index + 1} name`}
          onChange={(e) => onUpdate(index, { name: e.target.value })}
          className="flex-1 min-w-0"
        />

        <input
          ref={inputRef}
          type="file"
          accept={PHOTO_ACCEPT}
          className="sr-only"
          disabled={disabled || busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={triggerPicker}
          disabled={disabled || busy}
          aria-label={person.photo ? `Replace photo for person ${index + 1}` : `Upload photo for person ${index + 1}`}
          className="cursor-pointer min-h-[44px] sm:min-h-0"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : person.photo ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ImagePlus className="h-3.5 w-3.5" />
          )}
          {person.photo ? "Replace" : "Photo"}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onRemove(index)}
          disabled={disabled || busy}
          aria-label={`Remove person ${index + 1}`}
          className="cursor-pointer text-muted-foreground hover:text-destructive min-h-[44px] min-w-[44px] sm:min-h-9 sm:min-w-9"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      {photoError && (
        <p className="text-xs text-destructive pl-8" role="alert">
          {photoError}
        </p>
      )}
    </div>
  );
}

export function PersonListField({
  field,
  value,
  onChange,
  error,
  chapterId,
  slideId,
  disabled,
}: FieldProps<PersonItem[]>) {
  const headingId = useId();
  const max = field.count ?? DEFAULT_MAX;

  // Ensure each row has a stable client-generated _rowId so dnd-kit / React
  // keys survive reorder without remounting (which would collapse focus / IME).
  // _rowId flows through onChange and gets persisted in JSON config — that's
  // fine, it's just a string field.
  const people: PersonItem[] = useMemo(
    () =>
      (value ?? []).map((p) =>
        p._rowId ? p : { ...p, _rowId: crypto.randomUUID() }
      ),
    [value]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const rowIds = people.map((p) => p._rowId as string);

  const update = (i: number, patch: Partial<PersonItem>) => {
    onChange(people.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  };

  const remove = (i: number) => {
    onChange(people.filter((_, idx) => idx !== i));
  };

  const add = () => {
    if (people.length >= max) return;
    onChange([...people, { name: "", photo: "", _rowId: crypto.randomUUID() }]);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = rowIds.indexOf(String(active.id));
    const newIndex = rowIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    onChange(arrayMove(people, oldIndex, newIndex));
  };

  const atCap = people.length >= max;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label id={headingId} className="text-sm font-medium">
          {field.label}
        </Label>
        <span className="text-xs text-muted-foreground">
          {people.length}/{max}
        </span>
      </div>

      <div role="group" aria-labelledby={headingId} className="space-y-2">
        {people.length === 0 && (
          <p className="text-xs text-muted-foreground rounded-md border border-dashed border-input p-3 text-center">
            No people added yet.
          </p>
        )}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
            {people.map((person, i) => (
              <SortablePersonRow
                key={rowIds[i]}
                rowId={rowIds[i]}
                index={i}
                person={person}
                disabled={disabled}
                chapterId={chapterId}
                slideId={slideId}
                fieldKey={field.key}
                onUpdate={update}
                onRemove={remove}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={add}
        disabled={disabled || atCap}
        className="cursor-pointer"
      >
        <Plus className="h-4 w-4" />
        Add person
      </Button>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
