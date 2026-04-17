"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { GripVertical, Plus, Trash2 } from "lucide-react";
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
import type { FieldProps, StatItem } from "./types";

const DEFAULT_MAX = 6;

// IMPORTANT: value/label are STRINGS to preserve Indian formatting like
// "53,882cr" or "3,56,436" — never cast to Number.

interface SortableStatRowProps {
  rowId: string;
  index: number;
  stat: StatItem;
  disabled?: boolean;
  onUpdate: (i: number, patch: Partial<StatItem>) => void;
  onRemove: (i: number) => void;
}

function SortableStatRow({
  rowId,
  index,
  stat,
  disabled,
  onUpdate,
  onRemove,
}: SortableStatRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: rowId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-center gap-2 rounded-md border bg-card p-2",
        isDragging && "opacity-50 shadow-lg ring-2 ring-primary z-10"
      )}
    >
      <button
        type="button"
        aria-label={`Reorder stat ${index + 1}`}
        className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground touch-none flex items-center justify-center min-h-[44px] min-w-[24px] sm:min-h-0 sm:min-w-0"
        disabled={disabled}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </button>

      <Input
        value={stat.value}
        placeholder="Value"
        disabled={disabled}
        aria-label={`Stat ${index + 1} value`}
        onChange={(e) => onUpdate(index, { value: e.target.value })}
        className="flex-1 min-w-0"
      />
      <Input
        value={stat.label}
        placeholder="Label"
        disabled={disabled}
        aria-label={`Stat ${index + 1} label`}
        onChange={(e) => onUpdate(index, { label: e.target.value })}
        className="flex-1 min-w-0"
      />

      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => onRemove(index)}
        disabled={disabled}
        aria-label={`Remove stat ${index + 1}`}
        className="cursor-pointer text-muted-foreground hover:text-destructive min-h-[44px] min-w-[44px] sm:min-h-9 sm:min-w-9"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function StatListField({
  field,
  value,
  onChange,
  error,
  disabled,
}: FieldProps<StatItem[]>) {
  const headingId = useId();
  const max = field.count ?? DEFAULT_MAX;

  // Empty state: show one empty row by default so user doesn't have to click Add.
  const stats: StatItem[] = value && value.length > 0 ? value : [{ value: "", label: "" }];

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Stable row ids (index-based — fine because list mutations always go through onChange).
  const rowIds = stats.map((_, i) => `stat-${i}`);

  const update = (i: number, patch: Partial<StatItem>) => {
    onChange(stats.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  };

  const remove = (i: number) => {
    const next = stats.filter((_, idx) => idx !== i);
    onChange(next);
  };

  const add = () => {
    if (stats.length >= max) return;
    onChange([...stats, { value: "", label: "" }]);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = rowIds.indexOf(String(active.id));
    const newIndex = rowIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    onChange(arrayMove(stats, oldIndex, newIndex));
  };

  const atCap = stats.length >= max;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label id={headingId} className="text-sm font-medium">
          {field.label}
        </Label>
        <span className="text-xs text-muted-foreground">
          {stats.length}/{max}
        </span>
      </div>

      <div role="group" aria-labelledby={headingId} className="space-y-2">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
            {stats.map((stat, i) => (
              <SortableStatRow
                key={rowIds[i]}
                rowId={rowIds[i]}
                index={i}
                stat={stat}
                disabled={disabled}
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
        Add stat
      </Button>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
