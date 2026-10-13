"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";

export interface Visitor {
  visitor_name: string;
  company_name?: string;
  category?: string;
  invited_by: string;
}

interface VisitorListEditorProps {
  visitors: Visitor[];
  onChange: (visitors: Visitor[]) => void;
  allNames: string[];
  disabled?: boolean;
}

const visitorFields = [
  { key: "visitor_name", label: "Name", placeholder: "Visitor name" },
  { key: "company_name", label: "Company Name", placeholder: "Company name" },
  { key: "category", label: "Category", placeholder: "Category" },
  { key: "invited_by", label: "Invited By", placeholder: "Invited by" },
] as const;

export function VisitorListEditor({ visitors, onChange, allNames, disabled = false }: VisitorListEditorProps) {
  const editorId = useId();
  const addVisitor = () => {
    onChange([...visitors, { visitor_name: "", company_name: "", category: "", invited_by: "" }]);
  };
  const removeVisitor = (index: number) => {
    onChange(visitors.filter((_, i) => i !== index));
  };
  const updateVisitor = (index: number, key: keyof Visitor, value: string) => {
    onChange(visitors.map((visitor, i) => i === index ? { ...visitor, [key]: value } : visitor));
  };

  return (
    <div className="space-y-3">
      {visitors.map((visitor, i) => (
        <div key={i} className="flex items-start gap-2 rounded-md bg-muted/40 p-3">
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {visitorFields.map(({ key, label, placeholder }) => {
              const inputId = `${editorId}-${i}-${key}`;
              return (
                <div key={key} className="min-w-0 space-y-1">
                  <Label htmlFor={inputId} className="text-xs text-muted-foreground">{label}</Label>
                  <Input
                    id={inputId}
                    aria-label={`${label} for visitor ${i + 1}`}
                    className="h-11 min-w-0"
                    placeholder={placeholder}
                    value={visitor[key] || ""}
                    disabled={disabled}
                    onChange={(e) => updateVisitor(i, key, e.target.value)}
                    list={key === "invited_by" ? `${editorId}-hosts` : undefined}
                  />
                </div>
              );
            })}
          </div>
          <Button type="button" variant="ghost" size="icon" className="mt-5 h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive"
            aria-label={`Remove visitor ${i + 1}`} disabled={disabled} onClick={() => removeVisitor(i)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <datalist id={`${editorId}-hosts`}>
        {allNames.map((name) => <option key={name} value={name} />)}
      </datalist>
      <Button type="button" variant="outline" className="h-11 w-full border-dashed" disabled={disabled} onClick={addVisitor}>
        <Plus className="h-4 w-4" />
        Add Visitor
      </Button>
      <p className="text-xs text-muted-foreground">
        {visitors.length} visitor{visitors.length !== 1 ? "s" : ""} added. Up to 4 visitors per slide.
      </p>
    </div>
  );
}
