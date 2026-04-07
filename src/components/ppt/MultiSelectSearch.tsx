"use client";

import { useState, useRef, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { X, Search, ChevronDown } from "lucide-react";

interface MultiSelectSearchProps {
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
  placeholder?: string;
}

export function MultiSelectSearch({
  options,
  selected,
  onChange,
  placeholder = "Search and select...",
}: MultiSelectSearchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = options.filter(
    (opt) =>
      opt.toLowerCase().includes(search.toLowerCase()) && !selected.includes(opt)
  );

  const addItem = (item: string) => {
    onChange([...selected, item]);
    setSearch("");
  };

  const removeItem = (item: string) => {
    onChange(selected.filter((s) => s !== item));
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Trigger */}
      <div
        className="min-h-[36px] w-full rounded-md border border-input bg-background px-2 py-1 text-sm cursor-text flex flex-wrap items-center gap-1"
        onClick={() => {
          setIsOpen(true);
          inputRef.current?.focus();
        }}
      >
        {selected.map((item) => (
          <Badge
            key={item}
            variant="secondary"
            className="text-xs gap-1 py-0 h-6"
          >
            {item}
            <button
              onClick={(e) => {
                e.stopPropagation();
                removeItem(item);
              }}
              className="ml-0.5 hover:text-red-500"
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
        <input
          ref={inputRef}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder={selected.length === 0 ? placeholder : ""}
          className="flex-1 min-w-[80px] bg-transparent outline-none text-sm placeholder:text-muted-foreground"
        />
        <ChevronDown className="h-3 w-3 text-gray-400 flex-shrink-0" />
      </div>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute z-50 mt-1 w-full bg-popover border border-border rounded-md shadow-lg max-h-48 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="px-3 py-2 text-xs text-gray-400">
              {search ? "No matches found" : "All members selected"}
            </p>
          ) : (
            filtered.map((opt) => (
              <button
                key={opt}
                onClick={() => addItem(opt)}
                className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                {opt}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
