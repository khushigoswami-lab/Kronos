"use client";

import { useId, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  AlertTriangle,
  FilmIcon,
  GripVertical,
  ImageIcon,
  Loader2,
  Plus,
  Presentation,
  Trash2,
} from "lucide-react";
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
import type { FieldProps } from "./types";
import { uploadFileWithProgress } from "./upload";

const ACCEPT = ".mp4,.webm,.mov,.jpg,.jpeg,.png,.pptx";
const ACCEPT_MIME =
  "video/mp4,video/webm,video/quicktime,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/octet-stream";
const WARN_COUNT = 5;

export interface PowerSlotItem {
  order: number;
  title?: string;
  media_path: string;
  media_type: "video" | "image" | "pptx";
  /** Stable client-side id for reorder (not persisted). */
  _rowId?: string;
}

function detectMediaType(file: File): "video" | "image" | "pptx" {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pptx")) return "pptx";
  if (name.endsWith(".mp4") || name.endsWith(".webm") || name.endsWith(".mov")) return "video";
  return "image";
}

function mediaIcon(type: "video" | "image" | "pptx") {
  if (type === "video") return <FilmIcon className="h-3.5 w-3.5" aria-hidden="true" />;
  if (type === "pptx") return <Presentation className="h-3.5 w-3.5" aria-hidden="true" />;
  return <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />;
}

interface SortableSlotRowProps {
  rowId: string;
  index: number;
  slot: PowerSlotItem;
  disabled?: boolean;
  chapterId: string;
  slideId: string;
  onUpdate: (i: number, patch: Partial<PowerSlotItem>) => void;
  onRemove: (i: number) => void;
}

function SortableSlotRow({
  rowId,
  index,
  slot,
  disabled,
  chapterId,
  slideId,
  onUpdate,
  onRemove,
}: SortableSlotRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: rowId });
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const id = useId();

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const filename = slot.media_path ? slot.media_path.split("/").pop() ?? slot.media_path : "";

  const triggerPicker = () => {
    if (disabled || busy) return;
    inputRef.current?.click();
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    setProgress(0);
    setUploadError(null);
    const detectedType = detectMediaType(file);
    try {
      const result = await uploadFileWithProgress({
        chapterId,
        slideId,
        fieldKey: `power-slot-${rowId}-media`,
        file,
        onProgress: setProgress,
      });
      onUpdate(index, { media_path: result.fileUrl, media_type: detectedType });
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      setProgress(0);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex flex-col gap-2 rounded-md border bg-card p-3",
        isDragging && "opacity-50 shadow-lg ring-2 ring-primary z-10"
      )}
    >
      <div className="flex items-start gap-2">
        {/* Drag handle */}
        <button
          type="button"
          aria-label={`Reorder power slot ${index + 1}`}
          className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground touch-none flex items-center justify-center min-h-[44px] min-w-[24px] sm:min-h-0 sm:min-w-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 mt-1"
          disabled={disabled}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex flex-col gap-2 flex-1 min-w-0">
          {/* Title input */}
          <Input
            id={`${id}-title`}
            value={slot.title ?? ""}
            placeholder={`Power Slot ${index + 1} title`}
            disabled={disabled}
            aria-label={`Power slot ${index + 1} title`}
            onChange={(e) => onUpdate(index, { title: e.target.value })}
          />

          {/* Upload area */}
          <input
            ref={inputRef}
            type="file"
            accept={`${ACCEPT_MIME},${ACCEPT}`}
            className="sr-only"
            disabled={disabled || busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />

          {busy ? (
            <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Uploading… {progress}%</span>
              </div>
              <Progress value={progress} aria-label="Upload progress" />
            </div>
          ) : slot.media_path ? (
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2">
              <span className="text-muted-foreground">{mediaIcon(slot.media_type)}</span>
              <span className="text-xs text-muted-foreground truncate flex-1" title={filename}>
                {filename}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={triggerPicker}
                disabled={disabled}
                className="cursor-pointer shrink-0"
                aria-label={`Replace media for power slot ${index + 1}`}
              >
                Replace
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={triggerPicker}
              disabled={disabled}
              aria-label={`Upload media for power slot ${index + 1}`}
              className={cn(
                "flex w-full items-center justify-center gap-2 rounded-md border-2 border-dashed border-input",
                "px-4 py-4 text-sm text-muted-foreground transition-colors",
                "hover:border-primary hover:bg-accent/40",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                "disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              )}
            >
              <FilmIcon className="h-4 w-4" aria-hidden="true" />
              <span>Click to upload media (video, image, or .pptx)</span>
            </button>
          )}

          {uploadError && (
            <p className="text-xs text-destructive">{uploadError}</p>
          )}
        </div>

        {/* Delete button */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onRemove(index)}
          disabled={disabled || busy}
          aria-label={`Remove power slot ${index + 1}`}
          className="cursor-pointer text-muted-foreground hover:text-destructive mt-1 min-h-[44px] min-w-[44px] sm:min-h-9 sm:min-w-9"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/**
 * PowerSlotsField — variable-count media card list (video/image/pptx) that
 * the generator interleaves between weekly_presentation slides.
 *
 * Value shape: Array<PowerSlotItem>
 */
export function PowerSlotsField({
  field,
  value,
  onChange,
  chapterId,
  slideId,
  disabled,
}: FieldProps<PowerSlotItem[]>) {
  const slots: PowerSlotItem[] = Array.isArray(value) ? value : [];
  // Monotonic counter for stable row IDs — avoids impure Date.now() during render
  const rowIdCounter = useRef(0);

  // Ensure every slot has a stable _rowId
  const slotsWithIds = slots.map((s, i) => ({
    ...s,
    _rowId: s._rowId ?? `ps-${i}-${s.media_path}`,
  }));

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const rebuildOrders = (items: PowerSlotItem[]): PowerSlotItem[] =>
    items.map((s, i) => ({ ...s, order: i + 1 }));

  const handleAdd = () => {
    const newSlot: PowerSlotItem = {
      order: slotsWithIds.length + 1,
      title: "",
      media_path: "",
      media_type: "video",
      _rowId: `ps-new-${++rowIdCounter.current}`,
    };
    onChange(rebuildOrders([...slotsWithIds, newSlot]));
  };

  const handleRemove = (i: number) => {
    const next = [...slotsWithIds];
    next.splice(i, 1);
    onChange(rebuildOrders(next));
  };

  const handleUpdate = (i: number, patch: Partial<PowerSlotItem>) => {
    const next = slotsWithIds.map((s, idx) => (idx === i ? { ...s, ...patch } : s));
    onChange(rebuildOrders(next));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = slotsWithIds.findIndex((s) => s._rowId === active.id);
    const newIdx = slotsWithIds.findIndex((s) => s._rowId === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    onChange(rebuildOrders(arrayMove(slotsWithIds, oldIdx, newIdx)));
  };

  const overLimit = slotsWithIds.length > WARN_COUNT;

  return (
    <div className="space-y-3">
      <Label className="text-sm font-medium">{field.label || "Power Slots"}</Label>

      {overLimit && (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            You have {slotsWithIds.length} power slots. More than {WARN_COUNT} may make the
            weekly presentation section feel crowded.
          </span>
        </div>
      )}

      {slotsWithIds.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">
          No power slots added yet. Click &ldquo;+ Add Power Slot&rdquo; to add media that will be
          interleaved between weekly presentation slides.
        </p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={slotsWithIds.map((s) => s._rowId!)}
            strategy={verticalListSortingStrategy}
          >
            <div className="flex flex-col gap-2">
              {slotsWithIds.map((slot, i) => (
                <SortableSlotRow
                  key={slot._rowId}
                  rowId={slot._rowId!}
                  index={i}
                  slot={slot}
                  disabled={disabled}
                  chapterId={chapterId}
                  slideId={slideId}
                  onUpdate={handleUpdate}
                  onRemove={handleRemove}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleAdd}
        disabled={disabled}
        className="cursor-pointer gap-1.5"
        aria-label="Add power slot"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add Power Slot
      </Button>
    </div>
  );
}
