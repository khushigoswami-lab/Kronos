"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2 } from "lucide-react";

interface Visitor {
  visitor_name: string;
  invited_by: string;
}

interface VisitorListEditorProps {
  visitors: Visitor[];
  onChange: (visitors: Visitor[]) => void;
  allNames: string[];
}

export function VisitorListEditor({
  visitors,
  onChange,
  allNames,
}: VisitorListEditorProps) {
  const addVisitor = () => {
    onChange([...visitors, { visitor_name: "", invited_by: "" }]);
  };

  const removeVisitor = (index: number) => {
    onChange(visitors.filter((_, i) => i !== index));
  };

  const updateVisitor = (index: number, key: string, value: string) => {
    onChange(
      visitors.map((v, i) => (i === index ? { ...v, [key]: value } : v))
    );
  };

  return (
    <div className="space-y-2">
      {visitors.length > 0 && (
        <div className="flex gap-2 px-2 text-[10px] text-gray-400 uppercase tracking-wider">
          <span className="w-4">#</span>
          <span className="flex-1">Visitor Name</span>
          <span className="flex-1">Invited By</span>
          <span className="w-14"></span>
        </div>
      )}
      {visitors.map((visitor, i) => (
        <div
          key={i}
          className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-gray-800/30 rounded-md"
        >
          <span className="text-[10px] text-gray-400 w-4 text-center flex-shrink-0">
            {i + 1}
          </span>
          <Input
            className="h-8 text-xs flex-1"
            placeholder="Visitor name"
            value={visitor.visitor_name || ""}
            onChange={(e) => updateVisitor(i, "visitor_name", e.target.value)}
          />
          <Input
            className="h-8 text-xs flex-1"
            placeholder="Invited by"
            value={visitor.invited_by || ""}
            onChange={(e) => updateVisitor(i, "invited_by", e.target.value)}
            list={`invited-by-${i}`}
          />
          <datalist id={`invited-by-${i}`}>
            {allNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-1.5 text-gray-400 hover:text-red-500 flex-shrink-0"
            onClick={() => removeVisitor(i)}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ))}
      <button
        onClick={addVisitor}
        className="w-full py-1.5 border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 rounded-md hover:border-gray-400 dark:hover:border-gray-500 transition-colors text-xs"
      >
        <Plus className="h-3 w-3 inline mr-1" />
        Add Visitor
      </button>
      <p className="text-[10px] text-gray-400">
        {visitors.length} visitor{visitors.length !== 1 ? "s" : ""} added.
      </p>
    </div>
  );
}
