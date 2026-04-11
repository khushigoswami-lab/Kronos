"use client";

import { useRef } from "react";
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

interface SlideField {
  key: string;
  label: string;
  type: string;
  placeholder?: string;
  default?: string;
}

interface PersonCard {
  [key: string]: string;
}

interface MultiPersonEditorProps {
  people: PersonCard[];
  fields: SlideField[];
  allNames: string[];
  onChange: (people: PersonCard[]) => void;
  onFileUpload: (file: File, personIndex: number, fieldKey: string) => void;
  memberPhotoMap?: Record<string, string>;
}

export function MultiPersonEditor({
  people,
  fields,
  allNames,
  onChange,
  onFileUpload,
  memberPhotoMap,
}: MultiPersonEditorProps) {
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const addPerson = () => {
    const empty: PersonCard = {};
    fields.forEach((f) => {
      empty[f.key] = f.default || "";
    });
    onChange([...people, empty]);
  };

  const removePerson = (index: number) => {
    onChange(people.filter((_, i) => i !== index));
  };

  const updatePerson = (index: number, key: string, value: string) => {
    onChange(
      people.map((p, i) => (i === index ? { ...p, [key]: value } : p))
    );
  };

  // Separate fields into name fields, file fields, and other text fields
  const nameFields = fields.filter(
    (f) => f.type === "text" && (f.key === "name" || f.key === "sponsor_name" || f.key === "next_presenter")
  );
  const fileFields = fields.filter((f) => f.type === "photo" || f.type === "video");
  const otherTextFields = fields.filter(
    (f) =>
      f.type === "text" &&
      f.key !== "name" &&
      f.key !== "sponsor_name" &&
      f.key !== "next_presenter" &&
      f.key !== "title"
  );
  const numberFields = fields.filter((f) => f.type === "number");

  return (
    <div className="space-y-2">
      {/* Header row */}
      {people.length > 0 && (
        <div className="flex gap-2 px-2 text-[10px] text-gray-400 uppercase tracking-wider">
          <span className="w-5">#</span>
          {nameFields.map((f) => (
            <span key={f.key} className="flex-1">{f.label}</span>
          ))}
          {otherTextFields.map((f) => (
            <span key={f.key} className="flex-1">{f.label}</span>
          ))}
          {fileFields.map((f) => (
            <span key={f.key} className="w-16">{f.label}</span>
          ))}
          <span className="w-8"></span>
        </div>
      )}

      {/* Person rows */}
      {people.map((person, i) => (
        <div
          key={i}
          className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-gray-800/30 rounded-md"
        >
          <span className="text-[10px] text-gray-400 w-5 text-center flex-shrink-0">
            {i + 1}
          </span>

          {/* Name fields — dropdown */}
          {nameFields.map((f) => (
            <div key={f.key} className="flex-1 min-w-0">
              <Select
                value={person[f.key] || ""}
                onValueChange={(v) => {
                  updatePerson(i, f.key, v);
                  // Auto-fill photo from DB if name field and photo not yet set
                  if (f.key === "name" && memberPhotoMap && memberPhotoMap[v] && !person.photo) {
                    updatePerson(i, "photo", memberPhotoMap[v]);
                  }
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder={f.label} />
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
          ))}

          {/* Other text fields */}
          {otherTextFields.map((f) => (
            <div key={f.key} className="flex-1 min-w-0">
              <Input
                className="h-8 text-xs"
                placeholder={f.label}
                value={person[f.key] || ""}
                onChange={(e) => updatePerson(i, f.key, e.target.value)}
              />
            </div>
          ))}

          {/* File fields */}
          {fileFields.map((f) => {
            const refKey = `${i}-${f.key}`;
            return (
              <div key={f.key} className="w-16 flex-shrink-0">
                <input
                  type="file"
                  accept={f.type === "photo" ? "image/*" : "video/*"}
                  ref={(el) => {
                    fileInputRefs.current[refKey] = el;
                  }}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onFileUpload(file, i, f.key);
                  }}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2"
                  onClick={() => fileInputRefs.current[refKey]?.click()}
                >
                  {person[f.key] ? (
                    <CheckCircle2 className="h-3 w-3 text-green-600" />
                  ) : (
                    <Upload className="h-3 w-3 text-gray-400" />
                  )}
                </Button>
              </div>
            );
          })}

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

      {/* Add button */}
      <button
        onClick={addPerson}
        className="w-full py-1.5 border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 rounded-md hover:border-gray-400 dark:hover:border-gray-500 transition-colors text-xs"
      >
        <Plus className="h-3 w-3 inline mr-1" />
        Add Person
      </button>

      <p className="text-[10px] text-gray-400">
        {people.length} added. Max 10 per slide — extra will overflow to new slides automatically.
      </p>
    </div>
  );
}
