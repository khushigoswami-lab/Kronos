"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { FieldProps } from "./types";

/**
 * Numeric-only text input. Stores the string value (so empty state is
 * preserved) — the ppt-service parses to int on the Python side.
 *
 * Used by slide_46 Timer and slide_66 Timer (seconds).
 */
export function NumberField({
  field,
  value,
  onChange,
  error,
  disabled,
}: FieldProps<string>) {
  const id = useId();
  const text = value ?? field.default ?? "";

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {field.label}
      </Label>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={text}
        placeholder={field.placeholder ?? ""}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => {
          // Strip all non-digits so users can't paste/type letters.
          const digits = e.target.value.replace(/[^0-9]/g, "");
          onChange(digits);
        }}
      />
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
