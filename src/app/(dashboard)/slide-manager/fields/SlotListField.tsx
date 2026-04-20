"use client";

import { useId, useMemo } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, Trash2 } from "lucide-react";
import type { FieldProps, SlotItem } from "./types";

/**
 * Editor for `slot_list` — slide_61 Speaker Rotation's 4-slot grid.
 *
 * Per ppt-service/templates_misc.py::build_speaker_rotation_slide the
 * expected shape is `{ date, names, team_label }`. Values above the cap
 * are silently truncated by Python; we enforce the cap in the UI as well.
 *
 * Value is stored as a native array in slide config JSON (consistent with
 * StatListField/PersonListField pattern).
 */
const DEFAULT_MAX = 4;

export function SlotListField({
  field,
  value,
  onChange,
  error,
  disabled,
}: FieldProps<SlotItem[]>) {
  const headingId = useId();
  const max = field.count ?? DEFAULT_MAX;

  const slots: SlotItem[] = useMemo(
    () => (Array.isArray(value) ? value : []),
    [value]
  );

  const update = (i: number, patch: Partial<SlotItem>) => {
    onChange(slots.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  };

  const remove = (i: number) => {
    onChange(slots.filter((_, idx) => idx !== i));
  };

  const add = () => {
    if (slots.length >= max) return;
    onChange([...slots, { date: "", names: "", team_label: "" }]);
  };

  const atCap = slots.length >= max;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label id={headingId} className="text-sm font-medium">
          {field.label}
        </Label>
        <span className="text-xs text-muted-foreground">
          {slots.length}/{max}
        </span>
      </div>

      <div role="group" aria-labelledby={headingId} className="space-y-2">
        {slots.length === 0 && (
          <p className="text-xs text-muted-foreground rounded-md border border-dashed border-input p-3 text-center">
            No slots added yet.
          </p>
        )}

        {slots.map((slot, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-md border bg-card p-2"
          >
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-muted-foreground w-4 text-center shrink-0">
                {i + 1}
              </span>
              <Input
                value={slot.date}
                placeholder="Date (e.g. 01-04-2026)"
                disabled={disabled}
                aria-label={`Slot ${i + 1} date`}
                onChange={(e) => update(i, { date: e.target.value })}
                className="flex-1 min-w-0"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => remove(i)}
                disabled={disabled}
                aria-label={`Remove slot ${i + 1}`}
                className="cursor-pointer text-muted-foreground hover:text-destructive min-h-[44px] min-w-[44px] sm:min-h-9 sm:min-w-9"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <Input
              value={slot.names}
              placeholder="Presenter names (comma-separated)"
              disabled={disabled}
              aria-label={`Slot ${i + 1} names`}
              onChange={(e) => update(i, { names: e.target.value })}
            />
            <Input
              value={slot.team_label}
              placeholder="Team label (optional)"
              disabled={disabled}
              aria-label={`Slot ${i + 1} team label`}
              onChange={(e) => update(i, { team_label: e.target.value })}
            />
          </div>
        ))}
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
        Add Slot
      </Button>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
