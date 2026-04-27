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
 * C7 schema: each slot has only `date` (HTML5 date picker, ISO yyyy-mm-dd)
 * and `names` (free-text). The previous `team_label` field was dropped.
 *
 * The field schema may include:
 *   - `slot_fields: ["date", "names"]` — declares which sub-fields exist
 *   - `slot_field_types: { date: "date", names: "text" }` — per-sub-field input type
 *
 * Defaults (when schema omits these): sub-fields are `["date", "names"]`,
 * each rendered as `text` unless `slot_field_types` overrides.
 *
 * Value is stored as a native array in slide config JSON (consistent with
 * StatListField/PersonListField pattern).
 */
const DEFAULT_MAX = 4;
const DEFAULT_SLOT_FIELDS = ["date", "names"] as const;
const DEFAULT_SLOT_FIELD_TYPES: Record<string, "text" | "date"> = {
  date: "date",
  names: "text",
};

const SUB_FIELD_LABELS: Record<string, string> = {
  date: "date",
  names: "names",
};
const SUB_FIELD_PLACEHOLDERS: Record<string, string> = {
  date: "yyyy-mm-dd",
  names: "Presenter names (comma-separated)",
};

export function SlotListField({
  field,
  value,
  onChange,
  error,
  disabled,
}: FieldProps<SlotItem[]>) {
  const headingId = useId();
  const max = field.count ?? DEFAULT_MAX;
  const slotFields = field.slot_fields ?? DEFAULT_SLOT_FIELDS;
  const slotFieldTypes = field.slot_field_types ?? DEFAULT_SLOT_FIELD_TYPES;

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

  const blankSlot = (): SlotItem => {
    // Build a blank slot containing exactly the keys declared by slot_fields.
    // We strongly type as SlotItem (date+names) since that's the only shape
    // currently used; the Record build is defensive in case schema changes.
    const obj: Record<string, string> = {};
    for (const key of slotFields) obj[key] = "";
    return obj as unknown as SlotItem;
  };

  const add = () => {
    if (slots.length >= max) return;
    onChange([...slots, blankSlot()]);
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

        {slots.map((slot, i) => {
          const slotRecord = slot as unknown as Record<string, string>;
          // First sub-field shares its row with the remove button (so the
          // delete affordance always sits next to the date — the most common
          // visual anchor). The remaining sub-fields stack below.
          const [firstKey, ...restKeys] = slotFields;
          const firstType = slotFieldTypes[firstKey] ?? "text";

          return (
            <div
              key={i}
              className="flex flex-col gap-2 rounded-md border bg-card p-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground w-4 text-center shrink-0">
                  {i + 1}
                </span>
                <Input
                  type={firstType}
                  value={slotRecord[firstKey] ?? ""}
                  placeholder={SUB_FIELD_PLACEHOLDERS[firstKey]}
                  disabled={disabled}
                  aria-label={`Slot ${i + 1} ${SUB_FIELD_LABELS[firstKey] ?? firstKey}`}
                  onChange={(e) =>
                    update(i, { [firstKey]: e.target.value } as Partial<SlotItem>)
                  }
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

              {restKeys.map((key) => {
                const t = slotFieldTypes[key] ?? "text";
                return (
                  <Input
                    key={key}
                    type={t}
                    value={slotRecord[key] ?? ""}
                    placeholder={SUB_FIELD_PLACEHOLDERS[key]}
                    disabled={disabled}
                    aria-label={`Slot ${i + 1} ${SUB_FIELD_LABELS[key] ?? key}`}
                    onChange={(e) =>
                      update(i, { [key]: e.target.value } as Partial<SlotItem>)
                    }
                  />
                );
              })}
            </div>
          );
        })}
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
