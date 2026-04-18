"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { FieldProps } from "./types";

const HELP_TEXT = "One item per line — appears as bullets in the slide";

export function TextareaField({ field, value, onChange, error, disabled }: FieldProps<string>) {
  const id = useId();
  const text = value ?? field.default ?? "";

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {field.label}
      </Label>
      <textarea
        id={id}
        rows={6}
        value={text}
        placeholder={field.placeholder ?? ""}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? `${id}-error` : `${id}-help`}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm",
          "placeholder:text-muted-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:cursor-not-allowed disabled:opacity-50",
          "resize-y"
        )}
      />
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {HELP_TEXT}
      </p>
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
