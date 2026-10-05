"use client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DESIGNATION_DISPLAY_MODE_OPTIONS, type DesignationDisplayMode } from "@/lib/ppt/designation-template-registry";
import { cn } from "@/lib/utils";

type Props = {
  value: DesignationDisplayMode;
  onValueChange: (value: DesignationDisplayMode) => void;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
  compact?: boolean;
  defaultOpen?: boolean;
};

/** The role's one subtitle setting: the same five modes and labels on every surface. */
export function DisplayModeSelect({ value, onValueChange, id, ariaLabel, disabled, compact, defaultOpen }: Props) {
  return (
    <Select value={value} onValueChange={(next) => onValueChange(next as DesignationDisplayMode)} disabled={disabled} defaultOpen={defaultOpen}>
      <SelectTrigger id={id} aria-label={ariaLabel} className={cn(compact && "h-8 text-xs")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {DESIGNATION_DISPLAY_MODE_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value} className={cn(compact && "text-xs")}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
