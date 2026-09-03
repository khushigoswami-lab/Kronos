"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { FieldProps } from "./types";

export function TextField({ field, value, onChange, error, disabled }: FieldProps<string>) {
  const id = useId();
  const text = value ?? field.default ?? "";

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {field.label}
      </Label>
      <Input
        id={id}
        value={text}
        placeholder={field.placeholder ?? ""}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
