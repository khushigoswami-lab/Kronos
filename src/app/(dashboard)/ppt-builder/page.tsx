"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Badge } from "@/components/ui/badge";
import {
  Presentation,
  Download,
  Plus,
  Trash2,
  Save,
  Loader2,
  CheckCircle2,
  User,
  LayoutGrid,
  FileText,
  ArrowLeft,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useMembers } from "@/hooks/useMembers";

// ── Types ────────────────────────────────────────────────────────

interface SlideField {
  key: string;
  label: string;
  type: "text" | "number" | "textarea" | "photo" | "video" | "person_list" | "visitor_list" | "stat_list" | "committee_rows";
  placeholder?: string;
  default?: string;
  count?: number;
  person_fields?: string[];
  visitor_fields?: string[];
  stat_fields?: string[];
  row_counts?: number[];
}

interface SlideDef {
  id: string;
  order: number;
  label: string;
  section: string;
  template: string;
  multi?: boolean;
  fields: SlideField[];
}

interface MeetingData {
  slides: Record<string, Record<string, unknown>>;
  enabled: Record<string, boolean>;
  last_saved?: string;
}

// ── API helpers ──────────────────────────────────────────────────

const api = {
  get: async (action: string) => {
    const res = await fetch(`/api/ppt?action=${action}`);
    return res.json();
  },
  post: async (action: string, body: unknown) => {
    const res = await fetch(`/api/ppt?action=${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.json();
  },
  upload: async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/ppt?action=upload`, {
      method: "POST",
      body: fd,
    });
    return res.json();
  },
};

// ── Main Component ───────────────────────────────────────────────

export default function PPTBuilderPage() {
  const { selectedChapterId } = useChapterContext();
  const { data: membersData } = useMembers(selectedChapterId, { status: "ACTIVE", limit: 200 });

  const [meetingConfig, setMeetingConfig] = useState<SlideDef[]>([]);
  const [meetingData, setMeetingData] = useState<MeetingData>({ slides: {}, enabled: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Step state
  const [selectedName, setSelectedName] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [selectedSlideId, setSelectedSlideId] = useState("");
  const [sectionFilter, setSectionFilter] = useState("All");
  const [cards, setCards] = useState<Record<string, string>[]>([{}]);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const selectedSlideDef = meetingConfig.find((s) => s.id === selectedSlideId);

  // Build names list from members
  const allNames = (membersData?.data ?? [])
    .map((m) => `${m.firstName} ${m.lastName}`.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

  // ── Init ──
  useEffect(() => {
    async function init() {
      try {
        const [configRes, dataRes] = await Promise.all([
          api.get("meeting-config"),
          api.get("meeting-data"),
        ]);
        setMeetingConfig(configRes.slides || []);
        const data = dataRes || { slides: {}, enabled: {} };
        if (!data.slides) data.slides = {};
        if (!data.enabled) data.enabled = {};
        setMeetingData(data);
      } catch (e) {
        setError("Failed to connect to PPT service. Make sure the Python PPT service is running on port 5051.");
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  // ── Name selection ──
  const handleNameSelect = (val: string) => {
    if (val) {
      setSelectedName(val);
      setNameInput("");
    }
  };

  const handleNameInput = (val: string) => {
    setNameInput(val);
    if (val.trim()) {
      setSelectedName(val.trim());
    }
  };

  // ── Slide selection ──
  const selectSlide = useCallback(
    (slideId: string) => {
      setSelectedSlideId(slideId);
      setDownloadUrl(null);

      // Load existing cards
      const existing = meetingData.slides[slideId];
      if (existing && Array.isArray((existing as Record<string, unknown>)._cards) && ((existing as Record<string, unknown>)._cards as unknown[]).length > 0) {
        setCards((existing as Record<string, unknown>)._cards as Record<string, string>[]);
      } else {
        setCards([{}]);
      }
    },
    [meetingData]
  );

  const resetSlide = () => {
    setSelectedSlideId("");
    setCards([{}]);
  };

  // ── Card management ──
  const addCard = () => {
    setCards((prev) => [...prev, {}]);
    toast.success(`Card ${cards.length + 1} added`);
  };

  const removeCard = (index: number) => {
    if (cards.length <= 1) {
      toast.error("Need at least 1 card");
      return;
    }
    setCards((prev) => prev.filter((_, i) => i !== index));
    toast.success("Card removed");
  };

  const updateCard = (index: number, key: string, value: string) => {
    setCards((prev) =>
      prev.map((card, i) => (i === index ? { ...card, [key]: value } : card))
    );
  };

  // ── File upload ──
  const handleFileUpload = async (index: number, key: string, file: File) => {
    try {
      const data = await api.upload(file);
      if (data.path) {
        updateCard(index, key, data.path);
        toast.success("File uploaded");
      } else if (data.error) {
        toast.error(data.error);
      }
    } catch {
      toast.error("Upload failed");
    }
  };

  // ── Save cards ──
  const saveCards = async () => {
    if (!selectedSlideId) return;
    setSaving(true);

    const updated = { ...meetingData };
    if (!updated.slides[selectedSlideId]) {
      updated.slides[selectedSlideId] = {};
    }

    // Auto-fill name into cards
    const filledCards = cards.map((card) => {
      const filled = { ...card };
      if (selectedName) {
        if (selectedSlideDef?.fields.some((f) => f.key === "name") && !filled.name) {
          filled.name = selectedName;
        }
        if (selectedSlideDef?.fields.some((f) => f.key === "sponsor_name") && !filled.sponsor_name) {
          filled.sponsor_name = selectedName;
        }
      }
      return filled;
    });

    (updated.slides[selectedSlideId] as Record<string, unknown>)._cards = filledCards;
    setMeetingData(updated);

    try {
      await api.post("save", updated);
      toast.success(`${filledCards.length} card(s) saved to "${selectedSlideDef?.label}"`);
    } catch {
      toast.error("Save failed");
    } finally {
      setSaving(false);
    }
  };

  // ── Generate PPT ──
  const generatePPT = async () => {
    // Save current cards first
    if (selectedSlideId) {
      await saveCards();
    }

    setGenerating(true);
    setDownloadUrl(null);

    try {
      const payload = { ...meetingData };
      const data = await api.post("generate-full", payload);

      if (data.error) {
        toast.error("Error: " + data.error);
      } else {
        const filename = data.filename;
        setDownloadUrl(`/api/ppt/download?file=${filename}`);
        toast.success("PPT generated!");
      }
    } catch {
      toast.error("Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  // ── Sections & filtering ──
  const sections = ["All", ...new Set(meetingConfig.map((s) => s.section))];
  const filteredSlides =
    sectionFilter === "All"
      ? meetingConfig
      : meetingConfig.filter((s) => s.section === sectionFilter);

  // ── Summary ──
  const summary = Object.entries(meetingData.slides)
    .filter(([, data]) => {
      const d = data as Record<string, unknown>;
      return Array.isArray(d._cards) && (d._cards as unknown[]).length > 0;
    })
    .map(([slideId, data]) => {
      const def = meetingConfig.find((s) => s.id === slideId);
      return {
        id: slideId,
        label: def?.label ?? slideId,
        count: ((data as Record<string, unknown>)._cards as unknown[]).length,
      };
    });

  const totalCards = summary.reduce((sum, s) => sum + s.count, 0);

  // ── Render ──
  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <Presentation className="h-6 w-6" /> PPT Builder
        </h1>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <Presentation className="h-6 w-6" /> PPT Builder
        </h1>
        <Card>
          <CardContent className="py-8">
            <div className="text-center space-y-3">
              <p className="text-red-600 font-medium">{error}</p>
              <p className="text-sm text-muted-foreground">
                Run the PPT service: <code className="bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded">cd ppt-service && python app.py</code>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Presentation className="h-6 w-6" /> PPT Builder
          </h1>
          <p className="text-sm text-muted-foreground">
            Build your BNI Kronos meeting presentation
          </p>
        </div>
      </div>

      {/* STEP 1: Choose Name */}
      <Card className="border-l-4 border-l-bni-red">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <span className="bg-bni-red text-white w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold">
              1
            </span>
            <User className="h-4 w-4" />
            Choose Your Name
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-end">
            <div className="flex-1 w-full">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                Select existing
              </Label>
              <Select value={selectedName} onValueChange={handleNameSelect}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="-- Select a name --" />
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
            <span className="text-xs text-muted-foreground font-semibold self-center">OR</span>
            <div className="flex-1 w-full">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                Type new name
              </Label>
              <Input
                className="mt-1"
                placeholder="Type a new name..."
                value={nameInput}
                onChange={(e) => handleNameInput(e.target.value)}
              />
            </div>
          </div>
          {selectedName && (
            <div className="bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 rounded-lg px-3 py-2 text-sm text-green-700 dark:text-green-300">
              Selected: <strong>{selectedName}</strong>
            </div>
          )}
        </CardContent>
      </Card>

      {/* STEP 2: Choose Slide */}
      <Card className="border-l-4 border-l-bni-red">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <span className="bg-bni-red text-white w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold">
              2
            </span>
            <LayoutGrid className="h-4 w-4" />
            Choose Slide
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Section filter tabs */}
          <div className="flex flex-wrap gap-2">
            {sections.map((section) => (
              <button
                key={section}
                onClick={() => setSectionFilter(section)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  sectionFilter === section
                    ? "bg-bni-red text-white border-bni-red"
                    : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-bni-red hover:text-bni-red"
                }`}
              >
                {section}
              </button>
            ))}
          </div>

          {/* Slide grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
            {filteredSlides.map((slide) => (
              <button
                key={slide.id}
                onClick={() => selectSlide(slide.id)}
                className={`text-left p-3 rounded-lg border-2 transition-all ${
                  selectedSlideId === slide.id
                    ? "border-bni-red bg-red-50 dark:bg-red-950/20"
                    : "border-gray-200 dark:border-gray-700 hover:border-bni-red hover:bg-gray-50 dark:hover:bg-gray-800"
                }`}
              >
                <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {slide.label}
                </p>
                <p className="text-[11px] text-muted-foreground">{slide.template}</p>
                <p className="text-[10px] text-bni-red uppercase tracking-wider mt-1">
                  {slide.section}
                </p>
              </button>
            ))}
          </div>

          {selectedSlideDef && (
            <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2 text-sm text-red-700 dark:text-red-300">
              Selected: <strong>{selectedSlideDef.label}</strong>
            </div>
          )}
        </CardContent>
      </Card>

      {/* STEP 3: Add Cards */}
      {selectedSlideDef && (
        <Card className="border-l-4 border-l-bni-red">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <span className="bg-bni-red text-white w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold">
                3
              </span>
              <FileText className="h-4 w-4" />
              Add Cards to &ldquo;{selectedSlideDef.label}&rdquo;
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Each card becomes its own slide in the final PPT.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Card entries */}
            {cards.map((card, cardIndex) => (
              <CardEntry
                key={cardIndex}
                index={cardIndex}
                card={card}
                fields={selectedSlideDef.fields}
                selectedName={selectedName}
                onUpdate={updateCard}
                onRemove={removeCard}
                onFileUpload={handleFileUpload}
                canRemove={cards.length > 1}
              />
            ))}

            {/* Add card button */}
            <button
              onClick={addCard}
              className="w-full py-3 border-2 border-dashed border-bni-red text-bni-red rounded-lg hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors font-medium text-sm"
            >
              <Plus className="h-4 w-4 inline mr-1" />
              Add Another Card
            </button>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-3">
              <Button onClick={saveCards} disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Save className="h-4 w-4 mr-2" />
                )}
                Save All Cards
              </Button>
              <Button variant="outline" onClick={resetSlide}>
                <ArrowLeft className="h-4 w-4 mr-2" />
                Pick Different Slide
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary Panel */}
      <Card className="border-l-4 border-l-green-500">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-600" />
            Added Cards Summary
          </CardTitle>
        </CardHeader>
        <CardContent>
          {summary.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No cards added yet. Pick a name & slide to get started.
            </p>
          ) : (
            <div className="space-y-2">
              {summary.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-800 last:border-b-0"
                >
                  <span className="text-sm font-semibold">{s.label}</span>
                  <Badge variant="destructive" className="text-xs">
                    {s.count} card{s.count > 1 ? "s" : ""}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 lg:left-64 bg-white dark:bg-gray-900 border-t-2 border-bni-red px-6 py-3 flex items-center justify-center gap-4 z-40">
        <span className="text-sm text-muted-foreground">
          {totalCards} card{totalCards !== 1 ? "s" : ""} across {summary.length} slide
          {summary.length !== 1 ? "s" : ""}
        </span>
        <Button onClick={generatePPT} disabled={generating} size="lg">
          {generating ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Download className="h-4 w-4 mr-2" />
          )}
          {generating ? "Generating..." : "Save & Generate PPT"}
        </Button>
        {downloadUrl && (
          <a
            href={downloadUrl}
            className="text-bni-red font-semibold text-sm hover:underline"
          >
            Download PPT
          </a>
        )}
      </div>
    </div>
  );
}

// ── Card Entry Component ─────────────────────────────────────────

interface CardEntryProps {
  index: number;
  card: Record<string, string>;
  fields: SlideField[];
  selectedName: string;
  onUpdate: (index: number, key: string, value: string) => void;
  onRemove: (index: number) => void;
  onFileUpload: (index: number, key: string, file: File) => void;
  canRemove: boolean;
}

function CardEntry({
  index,
  card,
  fields,
  selectedName,
  onUpdate,
  onRemove,
  onFileUpload,
  canRemove,
}: CardEntryProps) {
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  return (
    <div className="border-2 border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3 hover:border-gray-300 dark:hover:border-gray-600 transition-colors">
      <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-gray-800">
        <span className="text-sm font-bold text-bni-red">Card {index + 1}</span>
        {canRemove && (
          <Button
            variant="ghost"
            size="sm"
            className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30 h-7 px-2"
            onClick={() => onRemove(index)}
          >
            <Trash2 className="h-3 w-3 mr-1" />
            Remove
          </Button>
        )}
      </div>

      {fields.map((field) => {
        const isNameField = field.key === "name" || field.key === "sponsor_name";
        const value = card[field.key] ?? field.default ?? "";
        const displayValue = isNameField && !value && selectedName ? selectedName : value;

        if (field.type === "text") {
          return (
            <div key={field.key}>
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                {field.label}
              </Label>
              <Input
                className="mt-1"
                placeholder={field.placeholder || ""}
                value={displayValue}
                onChange={(e) => onUpdate(index, field.key, e.target.value)}
              />
            </div>
          );
        }

        if (field.type === "number") {
          return (
            <div key={field.key}>
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                {field.label}
              </Label>
              <Input
                type="number"
                className="mt-1"
                value={displayValue}
                onChange={(e) => onUpdate(index, field.key, e.target.value)}
              />
            </div>
          );
        }

        if (field.type === "textarea") {
          return (
            <div key={field.key}>
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                {field.label}
              </Label>
              <textarea
                className="mt-1 w-full min-h-[80px] rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={displayValue}
                onChange={(e) => onUpdate(index, field.key, e.target.value)}
              />
            </div>
          );
        }

        if (field.type === "photo" || field.type === "video") {
          const hasFile = !!card[field.key];
          return (
            <div key={field.key}>
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                {field.label}
              </Label>
              <div className="mt-1 flex items-center gap-3">
                <input
                  type="file"
                  accept={field.type === "photo" ? "image/*" : "video/*"}
                  ref={(el) => {
                    fileInputRefs.current[field.key] = el;
                  }}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onFileUpload(index, field.key, f);
                  }}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRefs.current[field.key]?.click()}
                >
                  <Upload className="h-3 w-3 mr-1" />
                  {hasFile ? "Replace" : "Upload"}
                </Button>
                {hasFile && (
                  <span className="text-xs text-green-600 flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Uploaded
                  </span>
                )}
              </div>
            </div>
          );
        }

        // For complex types (person_list, visitor_list, stat_list, committee_rows)
        // show a simplified text input for now
        if (
          field.type === "person_list" ||
          field.type === "visitor_list" ||
          field.type === "stat_list" ||
          field.type === "committee_rows"
        ) {
          return (
            <div key={field.key}>
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                {field.label}
                <span className="ml-1 text-[10px] normal-case">(use Full Meeting Builder for complex lists)</span>
              </Label>
              <p className="mt-1 text-xs text-muted-foreground italic">
                This field type is managed in the full meeting builder interface.
              </p>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
