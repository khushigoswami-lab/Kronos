"use client";

import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2, Upload, CheckCircle2 } from "lucide-react";

interface Person {
  name: string;
  role?: string;
  photo?: string;
}

interface PersonListEditorProps {
  people: Person[];
  onChange: (people: Person[]) => void;
  allNames: string[];
  showRole?: boolean;
  onFileUpload: (file: File, personIndex: number) => void;
  memberPhotoMap?: Record<string, string>;
}

export function PersonListEditor({
  people,
  onChange,
  allNames,
  showRole = true,
  onFileUpload,
  memberPhotoMap,
}: PersonListEditorProps) {
  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const addPerson = () => {
    onChange([...people, { name: "", role: "", photo: "" }]);
  };

  const removePerson = (index: number) => {
    onChange(people.filter((_, i) => i !== index));
  };

  const updatePerson = (index: number, key: string, value: string) => {
    onChange(
      people.map((p, i) => (i === index ? { ...p, [key]: value } : p))
    );
  };

  return (
    <div className="space-y-2">
      {people.map((person, i) => (
        <div
          key={i}
          className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-gray-800/30 rounded-md"
        >
          <span className="text-[10px] text-gray-400 w-4 text-center flex-shrink-0">
            {i + 1}
          </span>

          {/* Name — dropdown with search */}
          <div className="flex-1 min-w-0">
            <Select
              value={person.name || ""}
              onValueChange={(v) => {
                updatePerson(i, "name", v);
                // Auto-fill photo from DB if not already set
                if (memberPhotoMap && memberPhotoMap[v] && !person.photo) {
                  updatePerson(i, "photo", memberPhotoMap[v]);
                }
              }}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Select name" />
              </SelectTrigger>
              <SelectContent>
                {allNames.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Role */}
          {showRole && (
            <Input
              className="h-8 text-xs w-32 flex-shrink-0"
              placeholder="Role"
              value={person.role || ""}
              onChange={(e) => updatePerson(i, "role", e.target.value)}
            />
          )}

          {/* Photo upload */}
          <input
            type="file"
            accept="image/*"
            ref={(el) => {
              fileInputRefs.current[i] = el;
            }}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFileUpload(f, i);
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2 flex-shrink-0"
            onClick={() => fileInputRefs.current[i]?.click()}
          >
            {person.photo ? (
              <CheckCircle2 className="h-3 w-3 text-green-600" />
            ) : (
              <Upload className="h-3 w-3 text-gray-400" />
            )}
          </Button>

          {/* Remove */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-1.5 text-gray-400 hover:text-red-500 flex-shrink-0"
            onClick={() => removePerson(i)}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ))}

      <button
        onClick={addPerson}
        className="w-full py-1.5 border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 rounded-md hover:border-gray-400 dark:hover:border-gray-500 transition-colors text-xs"
      >
        <Plus className="h-3 w-3 inline mr-1" />
        Add Person
      </button>

      <p className="text-[10px] text-gray-400">
        {people.length} people added. Max 10 per slide — extra will overflow to new slides.
      </p>
    </div>
  );
}
