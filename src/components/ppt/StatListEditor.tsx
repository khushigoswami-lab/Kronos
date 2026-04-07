"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2 } from "lucide-react";

interface Stat {
  value: string;
  label: string;
}

interface StatListEditorProps {
  stats: Stat[];
  onChange: (stats: Stat[]) => void;
}

export function StatListEditor({ stats, onChange }: StatListEditorProps) {
  const addStat = () => {
    onChange([...stats, { value: "", label: "" }]);
  };

  const removeStat = (index: number) => {
    onChange(stats.filter((_, i) => i !== index));
  };

  const updateStat = (index: number, key: string, value: string) => {
    onChange(
      stats.map((s, i) => (i === index ? { ...s, [key]: value } : s))
    );
  };

  return (
    <div className="space-y-2">
      {stats.length > 0 && (
        <div className="flex gap-2 px-2 text-[10px] text-gray-400 uppercase tracking-wider">
          <span className="w-4">#</span>
          <span className="w-28">Value</span>
          <span className="flex-1">Label</span>
          <span className="w-8"></span>
        </div>
      )}
      {stats.map((stat, i) => (
        <div
          key={i}
          className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-gray-800/30 rounded-md"
        >
          <span className="text-[10px] text-gray-400 w-4 text-center flex-shrink-0">
            {i + 1}
          </span>
          <Input
            className="h-8 text-xs w-28 flex-shrink-0 font-bold"
            placeholder="e.g. 11,707"
            value={stat.value || ""}
            onChange={(e) => updateStat(i, "value", e.target.value)}
          />
          <Input
            className="h-8 text-xs flex-1"
            placeholder="e.g. Chapters"
            value={stat.label || ""}
            onChange={(e) => updateStat(i, "label", e.target.value)}
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-1.5 text-gray-400 hover:text-red-500 flex-shrink-0"
            onClick={() => removeStat(i)}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ))}
      <button
        onClick={addStat}
        className="w-full py-1.5 border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 rounded-md hover:border-gray-400 dark:hover:border-gray-500 transition-colors text-xs"
      >
        <Plus className="h-3 w-3 inline mr-1" />
        Add Stat
      </button>
      <p className="text-[10px] text-gray-400">
        {stats.length} stat{stats.length !== 1 ? "s" : ""} added. Max 6 per slide.
      </p>
    </div>
  );
}
