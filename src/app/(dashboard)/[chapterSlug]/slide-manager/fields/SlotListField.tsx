"use client";

import { useCallback, useId, useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Calendar, Plus, Trash2 } from "lucide-react";
import { toDdMmmYyyy, toIsoDate } from "@/lib/date-format";
import type { FieldProps, SlotItem } from "./types";

/**
 * Editor for `slot_list` — slide_61 Speaker Rotation's 4-slot grid.
 *
 * The "date" sub-field is rendered as a *text input* sized for "28-Apr-2026"
 * paired with a compact native HTML5 date picker as a calendar-icon button.
 * Storage format is dd-MMM-yyyy. On read we accept yyyy-mm-dd (C7 v1) and
 * dd-mm-yyyy (legacy) and normalise to dd-MMM-yyyy.
 *
 * The picker emits ISO yyyy-mm-dd locally (no UTC parsing) so days never shift
 * by one in negative-offset locales — the conversion is purely lexical.
 *
 * The field schema may include:
 *   - `slot_fields: ["date", "names"]` — declares which sub-fields exist
 *   - `slot_field_types: { date: "date", names: "text" }` — kept for back-compat;
 *     "date" now means our dual text-input + picker pair, not raw <input type="date">.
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
  date: "28-Apr-2026",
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

  const update = useCallback(
    (i: number, patch: Partial<SlotItem>) => {
      onChange(slots.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
    },
    [slots, onChange]
  );

  const remove = (i: number) => {
    onChange(slots.filter((_, idx) => idx !== i));
  };

  const blankSlot = (): SlotItem => {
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
                {firstKey === "date" || firstType === "date" ? (
                  <DateSubField
                    slotIndex={i}
                    value={slotRecord[firstKey] ?? ""}
                    disabled={disabled}
                    onCommit={(v) =>
                      update(i, { [firstKey]: v } as Partial<SlotItem>)
                    }
                    className="flex-1 min-w-0"
                  />
                ) : (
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
                )}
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
                if (key === "date" || t === "date") {
                  return (
                    <DateSubField
                      key={key}
                      slotIndex={i}
                      value={slotRecord[key] ?? ""}
                      disabled={disabled}
                      onCommit={(v) =>
                        update(i, { [key]: v } as Partial<SlotItem>)
                      }
                    />
                  );
                }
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

/**
 * Internal: text input + native date picker pair.
 *
 * Behaviour:
 * - Loaded value is normalised to dd-MMM-yyyy for display via toDdMmmYyyy().
 * - User typing is held in local draft state until blur, then normalised &
 *   committed. Keeps the upstream value clean while letting the user edit.
 * - Native picker change fires a *fully formed* dd-MMM-yyyy value upstream.
 * - The picker is visually compact (icon-only) and labelled separately for AT.
 */
function DateSubField({
  slotIndex,
  value,
  disabled,
  onCommit,
  className,
}: {
  slotIndex: number;
  value: string;
  disabled?: boolean;
  onCommit: (next: string) => void;
  className?: string;
}) {
  const displayValue = toDdMmmYyyy(value) || (value ?? "");
  const [draft, setDraft] = useState<string | null>(null);
  const isoForPicker = toIsoDate(value);

  const labelBase = `Slot ${slotIndex + 1} date`;

  const handleBlur = () => {
    if (draft === null) return;
    const normalised = toDdMmmYyyy(draft);
    // If parse fails, keep whatever the user typed so they can correct it
    // (mirror MutableInput behaviour — don't silently wipe their text).
    onCommit(normalised || draft);
    setDraft(null);
  };

  return (
    <div className={`flex items-center gap-2 ${className ?? ""}`}>
      <Input
        type="text"
        value={draft ?? displayValue}
        placeholder={SUB_FIELD_PLACEHOLDERS.date}
        disabled={disabled}
        aria-label={labelBase}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleBlur}
        className="flex-1 min-w-0"
        // Canonical dd-MMM-yyyy is 11 chars but admins also type "29 September
        // 2026" (17). A tight cap silently cut the last digit off (R5 item 7), so
        // leave headroom; on blur the value is normalised to dd-MMM-yyyy anyway.
        maxLength={24}
        spellCheck={false}
        autoComplete="off"
        inputMode="text"
      />
      {/*
        Post-deploy fix #4: the picker icon was previously inside an
        aria-hidden <span> that wrapped a transparent overlay <input
        type="date">. Click events on the visible icon weren't reaching the
        input in some browsers, so the native picker never opened. Wrapping
        the icon + input in a <label> uses standard HTML semantics — clicks
        anywhere on the label delegate to its associated input, and
        keyboard activation works for free. The label is the click target;
        the input sits on top of it transparent for native UA hit-testing.
      */}
      <label
        className="relative inline-flex shrink-0 items-center justify-center rounded-md border border-input bg-transparent text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer min-h-[44px] min-w-[44px] sm:h-9 sm:w-9"
      >
        <Calendar className="h-4 w-4" aria-hidden />
        <input
          type="date"
          // Visually hidden but still receives focus + clicks; positioned to
          // overlap the calendar button so the native picker pops up beneath.
          className="absolute inset-0 cursor-pointer opacity-0"
          value={isoForPicker}
          disabled={disabled}
          aria-label={`${labelBase} picker`}
          onChange={(e) => {
            const iso = e.target.value;
            if (!iso) {
              onCommit("");
              return;
            }
            const formatted = toDdMmmYyyy(iso);
            // Falls back to the ISO string only if parse fails (defensive —
            // the native picker should always emit valid yyyy-mm-dd).
            onCommit(formatted || iso);
          }}
        />
      </label>
    </div>
  );
}
