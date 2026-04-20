"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import { VisitorListEditor } from "@/components/ppt/VisitorListEditor";
import type { FieldProps, VisitorItem } from "./types";

/**
 * Wraps the existing VisitorListEditor for the slide-manager panel.
 *
 * Fetches active member names from /api/ppt/members for the "Invited by"
 * autocomplete — same endpoint ppt-builder uses. The chapterId prop is
 * accepted for API symmetry; the endpoint is session-scoped so we do not
 * thread it into the URL (mirrors ppt-builder usage).
 *
 * Value shape: `VisitorItem[]` — stored natively in slide config JSON
 * (not a JSON-stringified string). Matches how StatListField/PersonListField
 * already work, and what ppt-service/app.py reads (sees `visitors: [...]`).
 */
export function VisitorListField({
  field,
  value,
  onChange,
  error,
  disabled,
}: FieldProps<VisitorItem[]>) {
  const headingId = useId();

  const visitors: VisitorItem[] = useMemo(
    () => (Array.isArray(value) ? value : []),
    [value]
  );

  const [allNames, setAllNames] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/ppt/members");
        if (!res.ok) return;
        const data = (await res.json()) as { names?: string[] };
        if (!cancelled) setAllNames(Array.isArray(data.names) ? data.names : []);
      } catch {
        // Autocomplete is a nice-to-have; keep UI working on fetch failure.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-2">
      <Label id={headingId} className="text-sm font-medium">
        {field.label}
      </Label>
      <div aria-labelledby={headingId} aria-disabled={disabled || undefined}>
        <VisitorListEditor
          visitors={visitors}
          allNames={allNames}
          onChange={(updated) => onChange(updated as VisitorItem[])}
        />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
