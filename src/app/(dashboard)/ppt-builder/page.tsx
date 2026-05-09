"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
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
  Zap,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useMembers } from "@/hooks/useMembers";
import { PersonListEditor } from "@/components/ppt/PersonListEditor";
import { VisitorListEditor } from "@/components/ppt/VisitorListEditor";
import { StatListEditor } from "@/components/ppt/StatListEditor";
import { MultiPersonEditor } from "@/components/ppt/MultiPersonEditor";
import { WeeklyPresentationCard } from "@/components/ppt/WeeklyPresentationCard";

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

// ── Progress helpers ─────────────────────────────────────────────
// The PPT generate endpoints take 20-40s on a full chapter deck (Python renders
// all enabled slides, then the bundle streams a ~270 MB zip). A plain "Generating…"
// spinner during that feels indistinguishable from a hang, so these helpers
// surface phase + elapsed time + byte counter instead.

function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Read a fetch Response body chunk-by-chunk, calling `onBytes` after each
 * chunk so callers can drive a progress indicator. Returns the final Blob.
 * Used by both generate paths so neither blocks on `await res.blob()` (which
 * gives no visibility while the ~270 MB zip is streaming back).
 */
async function streamBinaryToBlob(
  res: Response,
  onBytes: (received: number, expected: number) => void,
): Promise<Blob> {
  // Prefer real Content-Length; fall back to server-provided estimate.
  // X-Expected-Bytes is emitted by the zip bundle route (which streams via
  // Transfer-Encoding: chunked and therefore has no Content-Length).
  const expected =
    Number(res.headers.get("Content-Length")) ||
    Number(res.headers.get("X-Expected-Bytes")) ||
    0;

  if (!res.body) return res.blob();
  const reader = res.body.getReader();
  const parts: BlobPart[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      // Copy into a fresh ArrayBuffer so BlobPart's type narrowing is satisfied;
      // slice() returns ArrayBuffer, not the SharedArrayBuffer-ish ArrayBufferLike
      // that the raw Uint8Array carries.
      parts.push(
        value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength),
      );
      received += value.byteLength;
      onBytes(received, expected);
    }
  }
  return new Blob(parts, {
    type: res.headers.get("Content-Type") || undefined,
  });
}

interface GenerateCallbacks {
  onPhase: (phase: string) => void;
  onBytes: (received: number, expected: number) => void;
}

interface GenerateResult {
  filename: string;
  slidesGenerated: number;
  hasBundle: boolean;
  /** Blob URL of the generated file. Caller stores this as a fallback
   *  download link so a blocked auto-click (popup-blocker, headless tab)
   *  can still be recovered by clicking the visible link. Caller is
   *  responsible for revoking when a new generate starts. */
  blobUrl: string;
}

/**
 * POST to a binary-returning generate endpoint, stream the response with
 * progress callbacks, then trigger a browser download via blob URL.
 * Both Auto-Generate and the manual Generate button route through this.
 * Returns the blob URL so the caller can also surface it as a visible
 * fallback link, in case the auto-click gets blocked by the browser.
 */
async function downloadGeneratedDeck(
  url: string,
  body: unknown,
  fallbackFilename: string,
  { onPhase, onBytes }: GenerateCallbacks,
): Promise<GenerateResult> {
  onPhase("Rendering slides");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let detail = "";
    try {
      const j = await res.json();
      detail = j.error || JSON.stringify(j);
    } catch {
      detail = `HTTP ${res.status}`;
    }
    throw new Error(detail);
  }

  const disposition = res.headers.get("Content-Disposition") || "";
  const filenameMatch = /filename="?([^";]+)"?/.exec(disposition);
  const filename = filenameMatch?.[1] || fallbackFilename;
  const slidesGenerated = Number(res.headers.get("X-Slides-Generated")) || 0;
  const hasBundle = res.headers.get("X-Has-Bundle") === "1";

  onPhase(hasBundle ? "Downloading bundle" : "Downloading");
  const blob = await streamBinaryToBlob(res, onBytes);

  onPhase("Starting download");
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();

  return { filename, slidesGenerated, hasBundle, blobUrl };
}

// ── Main Component ───────────────────────────────────────────────

export default function PPTBuilderPage() {
  const { selectedChapterId } = useChapterContext();
  const { data: membersData } = useMembers(selectedChapterId, { status: "ACTIVE", limit: 100 });

  const [meetingConfig, setMeetingConfig] = useState<SlideDef[]>([]);
  const [meetingData, setMeetingData] = useState<MeetingData>({ slides: {}, enabled: {} });
  const [allNames, setAllNames] = useState<string[]>([]);
  const [membersList, setMembersList] = useState<any[]>([]);

  /** name → photo URL — used by PersonListEditor / MultiPersonEditor to auto-fill photos */
  const memberPhotoMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of membersList) {
      const fullName = `${m.firstName} ${m.lastName}`.trim();
      if (m.profile?.memberPhotoUrl) map[fullName] = m.profile.memberPhotoUrl;
    }
    return map;
  }, [membersList]);

  /** Re-fetch member list from DB — call this after adding a new member */
  const refreshMembers = useCallback(async () => {
    try {
      const res = await fetch("/api/ppt/members");
      const data = await res.json();
      setAllNames(data.names || []);
      setMembersList(data.members || []);
    } catch {
      console.error("Failed to refresh member names");
    }
  }, []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Mode: "auto" or "manual"
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [autoPreview, setAutoPreview] = useState<any>(null);
  const [meetingDate, setMeetingDate] = useState(() => {
    const d = new Date();
    return d.toISOString().split("T")[0]; // YYYY-MM-DD
  });
  const [weeklySlideCount, setWeeklySlideCount] = useState(0);
  const [weeklyMembers, setWeeklyMembers] = useState<string[]>([]);
  const [seatingInfo, setSeatingInfo] = useState<{ fileName?: string; uploadedAt?: string; totalSeats?: number } | null>(null);
  const [unmatchedSeats, setUnmatchedSeats] = useState<string[]>([]);
  const [uploadingSeating, setUploadingSeating] = useState(false);
  const seatingInputRef = useRef<HTMLInputElement | null>(null);

  // Step state
  const [selectedName, setSelectedName] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [selectedSlideId, setSelectedSlideId] = useState("");
  const [sectionFilter, setSectionFilter] = useState("All");
  const [cards, setCards] = useState<Record<string, string>[]>([{}]);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  // Generate-progress state: surfaces phase + elapsed + bytes under the button
  // so a 30-40s generate doesn't look like a hang.
  const [genPhase, setGenPhase] = useState("");
  const [genStartMs, setGenStartMs] = useState<number | null>(null);
  const [genDownloadStartMs, setGenDownloadStartMs] = useState<number | null>(null);
  const [genBytes, setGenBytes] = useState(0);
  const [genExpected, setGenExpected] = useState(0);
  const [nowTick, setNowTick] = useState(0);
  useEffect(() => {
    if (!generating || genStartMs === null) return;
    const id = setInterval(() => setNowTick(Date.now()), 500);
    return () => clearInterval(id);
  }, [generating, genStartMs]);
  const genElapsedMs =
    generating && genStartMs !== null ? Math.max(nowTick, Date.now()) - genStartMs : 0;

  // Handler for streaming byte progress. Captures the moment the first byte
  // arrives so ETA is computed over download time alone (excluding the
  // backend-render wait, which has different per-second behavior).
  const handleGenBytes = useCallback(
    (received: number, expected: number) => {
      setGenBytes(received);
      if (expected > 0) setGenExpected(expected);
      setGenDownloadStartMs((prev) => (prev === null ? Date.now() : prev));
    },
    [],
  );

  // Pretty progress line: "Downloading bundle · 0:24 · 47.3 / 270.1 MB (18%) · ~1:38 left"
  const genStatusLine = (() => {
    if (!generating) return "";
    const phase = genPhase || "Working";
    const elapsed = formatElapsed(genElapsedMs);
    if (genBytes === 0) return `${phase} · ${elapsed}`;

    const mb = (genBytes / (1024 * 1024)).toFixed(1);
    if (!genExpected || genExpected <= genBytes) {
      return `${phase} · ${elapsed} · ${mb} MB received`;
    }

    const totalMb = (genExpected / (1024 * 1024)).toFixed(1);
    const pct = Math.max(1, Math.min(99, Math.floor((genBytes / genExpected) * 100)));

    // ETA from download-only rate. Needs a few seconds of data to stabilize,
    // so we don't surface an ETA until we've seen >=1 second of download and
    // a meaningful fraction of bytes.
    let etaFragment = "";
    if (genDownloadStartMs !== null) {
      const dlElapsedMs = Date.now() - genDownloadStartMs;
      if (dlElapsedMs > 1500 && genBytes > 512 * 1024) {
        const bytesPerMs = genBytes / dlElapsedMs;
        const remainingMs = Math.max(0, (genExpected - genBytes) / bytesPerMs);
        etaFragment = ` · ~${formatElapsed(remainingMs)} left`;
      }
    }
    return `${phase} · ${elapsed} · ${mb} / ${totalMb} MB (${pct}%)${etaFragment}`;
  })();

  const resetGenerateProgress = () => {
    setGenPhase("");
    setGenStartMs(null);
    setGenDownloadStartMs(null);
    setGenBytes(0);
    setGenExpected(0);
  };

  const selectedSlideDef = meetingConfig.find((s) => s.id === selectedSlideId);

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
      } catch {
        setError("Failed to connect to PPT service. Make sure the Python PPT service is running on port 5051.");
      } finally {
        setLoading(false);
      }
    }

    async function fetchMembers() {
      try {
        const res = await fetch("/api/ppt/members");
        const data = await res.json();
        setAllNames(data.names || []);
        setMembersList(data.members || []);
      } catch {
        console.error("Failed to fetch member names");
      }
    }

    async function fetchAutoPreview() {
      try {
        const res = await fetch("/api/ppt/auto-generate");
        const data = await res.json();
        if (!data.error) {
          setAutoPreview(data);
          setUnmatchedSeats(data.unmatchedSeats || []);
        }
      } catch {
        // Silent fail
      }
    }

    async function fetchSeatingInfo() {
      try {
        const res = await fetch("/api/ppt/seating-arrangement");
        const data = await res.json();
        if (data.uploadedAt) setSeatingInfo(data);
      } catch { /* silent */ }
    }

    init();
    fetchMembers();
    fetchAutoPreview();
    fetchSeatingInfo();
  }, []);

  // ── Name selection ──
  // ── Auto Generate ──
  const handleAutoGenerate = async () => {
    setGenerating(true);
    setDownloadUrl(null);
    setGenStartMs(Date.now());
    setGenBytes(0);
    setGenPhase("Preparing");
    try {
      const result = await downloadGeneratedDeck(
        "/api/ppt/auto-generate",
        {
          meetingDate: new Date(meetingDate + "T00:00:00").toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
          }),
          weeklyMembers,
        },
        "BNI_Kronos_Meeting.pptx",
        { onPhase: setGenPhase, onBytes: handleGenBytes },
      );
      // Also expose the blob as a visible fallback link in case the auto-click
      // got silently suppressed by the browser. Revoke the previous URL so we
      // don't leak memory across back-to-back generates.
      setDownloadUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return result.blobUrl;
      });
      toast.success(`PPT generated with ${result.slidesGenerated} slides!`);
    } catch (e) {
      toast.error("Error: " + (e instanceof Error ? e.message : "Auto-generation failed"));
    } finally {
      setGenerating(false);
      resetGenerateProgress();
    }
  };

  const handleNameSelect = (val: string) => {
    if (val) {
      setSelectedName(val);
      setNameInput("");
      // Auto-fill profile fields into the current card if a slide is already selected
      if (selectedSlideDef) {
        const member = membersList.find((m) => `${m.firstName} ${m.lastName}`.trim() === val);
        if (member) {
          const fieldKeys = new Set(selectedSlideDef.fields.map((f) => f.key));
          setCards((prev) => {
            const card = { ...prev[0] };
            if (fieldKeys.has("photo") && !card.photo) card.photo = member.profile?.memberPhotoUrl || "";
            if (fieldKeys.has("company_logo") && !card.company_logo) card.company_logo = member.profile?.companyLogoUrl || "";
            if (fieldKeys.has("company") && !card.company) card.company = member.profile?.companyName || member.company || "";
            if (fieldKeys.has("business_type") && !card.business_type) card.business_type = member.profile?.presentingCategory || member.category || "";
            return [card, ...prev.slice(1)];
          });
        }
      }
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

      const slideDef = meetingConfig.find((s) => s.id === slideId);
      const isPersonSlide = slideDef?.fields.some((f) => f.type === "person_list" || f.type === "committee_rows");

      // Load existing cards
      const existing = meetingData.slides[slideId];
      if (existing && Array.isArray((existing as Record<string, unknown>)._cards) && ((existing as Record<string, unknown>)._cards as unknown[]).length > 0) {
        const existingCards = (existing as Record<string, unknown>)._cards as Record<string, string>[];
        if (isPersonSlide) {
          // Person-list slides use a single card — take only the first one
          setCards([existingCards[0] || {}]);
        } else {
          setCards(existingCards);
        }
      } else {
        setCards([{}]);
      }
    },
    [meetingData, meetingConfig]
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

    // Recurring groups: "set once, apply everywhere"
    const currentSlideDef = meetingConfig.find((s) => s.id === selectedSlideId);
    const recurringGroup = (currentSlideDef as any)?.recurring_group;
    if (recurringGroup && filledCards.length > 0) {
      const groupSlides = meetingConfig.filter((s) => (s as any).recurring_group === recurringGroup);
      for (const gs of groupSlides) {
        if (gs.id !== selectedSlideId) {
          (updated.slides[gs.id] as Record<string, unknown>) = { _cards: [...filledCards] };
        }
      }
    }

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
    setGenStartMs(Date.now());
    setGenBytes(0);
    setGenPhase("Preparing");
    try {
      const result = await downloadGeneratedDeck(
        "/api/ppt/generate-bundle",
        { ...meetingData },
        "BNI_Kronos_Meeting.pptx",
        { onPhase: setGenPhase, onBytes: handleGenBytes },
      );
      setDownloadUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return result.blobUrl;
      });
      toast.success("PPT generated!");
    } catch (e) {
      toast.error("Error: " + (e instanceof Error ? e.message : "Generation failed"));
    } finally {
      setGenerating(false);
      resetGenerateProgress();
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
      const hasPersonField = def?.fields.some((f) => f.type === "person_list" || f.type === "committee_rows");
      let count = ((data as Record<string, unknown>)._cards as unknown[]).length;
      let peopleCount = 0;
      if (hasPersonField) {
        try {
          const firstCard = ((data as Record<string, unknown>)._cards as Record<string, string>[])[0];
          const pKey = def?.fields.find((f) => f.type === "person_list" || f.type === "committee_rows")?.key || "people";
          const people = JSON.parse(firstCard?.[pKey] || "[]");
          peopleCount = Array.isArray(people) ? people.length : 0;
        } catch { peopleCount = 0; }
      }
      return {
        id: slideId,
        label: def?.label ?? slideId,
        count,
        hasPersonField,
        peopleCount,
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
      {/* R13 MR-A — Auto-Generate moved to /slide-manager.
          The page stays accessible (manual builder + form-based flows still
          work) but the primary auto-generate flow now lives on Slide
          Manager. This banner steers regular users to the new home. */}
      <div
        role="status"
        className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
      >
        <span>
          <strong className="font-medium">Moved to Slide Manager.</strong>{" "}
          The auto-generate flow now lives on the Slide Manager page. This
          page remains available for the manual builder and legacy flows.
        </span>
        <Link
          href="/slide-manager"
          className="inline-flex items-center gap-1 text-sm font-medium text-amber-700 dark:text-amber-200 hover:underline whitespace-nowrap"
        >
          Open Slide Manager →
        </Link>
      </div>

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
        {downloadUrl && (
          <a href={downloadUrl} className="text-sm font-medium text-green-600 hover:underline flex items-center gap-1">
            <Download className="h-4 w-4" /> Download PPT
          </a>
        )}
      </div>

      {/* Mode Toggle */}
      <div className="flex gap-2">
        <button
          onClick={() => setMode("auto")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            mode === "auto"
              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
          }`}
        >
          <Zap className="h-4 w-4" /> Auto Generate
        </button>
        <button
          onClick={() => setMode("manual")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            mode === "manual"
              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
          }`}
        >
          <LayoutGrid className="h-4 w-4" /> Manual Builder
        </button>
      </div>

      {/* ═══ AUTO GENERATE MODE ═══ */}
      {mode === "auto" && (
        <div className="space-y-4">
          {/* Meeting Date + Generate Button */}
          <Card>
            <CardContent className="pt-5 pb-5">
              <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-end">
                <div className="flex-1">
                  <Label className="text-xs text-gray-500">Meeting Date</Label>
                  <DatePicker
                    value={meetingDate}
                    onChange={setMeetingDate}
                    placeholder="Select meeting date"
                    className="mt-1"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Button onClick={handleAutoGenerate} disabled={generating} size="lg">
                    {generating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Zap className="h-4 w-4 mr-2" />}
                    {generating ? "Generating..." : "Auto Generate PPT"}
                  </Button>
                  {generating && (
                    <p className="text-xs text-muted-foreground tabular-nums">{genStatusLine}</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Auto-fill Preview */}
          {autoPreview && (
            <Card>
              <CardContent className="pt-5">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Auto-fill Preview</h2>
                <p className="text-xs text-gray-500 mb-4">These slides will be automatically filled from your member database and scores.</p>
                {!autoPreview.latestMonth && (
                  <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg">
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">No monthly score data found</p>
                    <p className="text-xs text-amber-600 dark:text-amber-500 mt-0.5">
                      11 stat slides (referrals, TYFCB, visitors, weekly stats, champions) will be blank. Import or calculate monthly scores first.
                    </p>
                  </div>
                )}
                <div className="space-y-3">
                  {Object.entries(autoPreview.byRole || {})
                    .filter(([role]) => role !== "Member")
                    .map(([role, members]: [string, any]) => (
                      <div key={role} className="flex items-start gap-3 py-2 border-b border-gray-100 dark:border-gray-800 last:border-b-0">
                        <Badge variant="secondary" className="text-xs mt-0.5 whitespace-nowrap">{role}</Badge>
                        <span className="text-sm text-gray-700 dark:text-gray-300">
                          {members.map((m: any) => `${m.firstName} ${m.lastName}`).join(", ")}
                        </span>
                      </div>
                    ))}
                  {autoPreview.byRole?.["Member"]?.length > 0 && (
                    <div className="flex items-start gap-3 py-2">
                      <Badge variant="outline" className="text-xs mt-0.5">Members</Badge>
                      <span className="text-sm text-gray-500">{autoPreview.byRole["Member"].length} members without roles</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Seating Arrangement Upload */}
          <Card>
            <CardContent className="pt-5 pb-5">
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Seating Arrangement</h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Upload the monthly seating arrangement Excel file to order weekly presentation slides by seat number.
                  </p>
                  {seatingInfo?.uploadedAt && (
                    <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" />
                      {seatingInfo.fileName} — {seatingInfo.totalSeats} seats — uploaded {new Date(seatingInfo.uploadedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  )}
                  {!seatingInfo?.uploadedAt && (
                    <p className="text-xs text-amber-600 mt-1">No seating file uploaded — slides will use alphabetical order.</p>
                  )}
                  {unmatchedSeats.length > 0 && (
                    <div className="mt-2 p-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md">
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                        {unmatchedSeats.length} name{unmatchedSeats.length !== 1 ? "s" : ""} in seating file didn&apos;t match any active member:
                      </p>
                      <p className="text-xs text-amber-600 dark:text-amber-500 mt-0.5 leading-relaxed">
                        {unmatchedSeats.join(" · ")}
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    ref={seatingInputRef}
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingSeating(true);
                      try {
                        const fd = new FormData();
                        fd.append("file", file);
                        const res = await fetch("/api/ppt/seating-arrangement", { method: "POST", body: fd });
                        const data = await res.json();
                        if (data.error) {
                          toast.error(data.error);
                        } else {
                          setSeatingInfo(data);
                          toast.success(`Seating arrangement loaded: ${data.totalSeats} seats from ${data.fileName}`);
                          // Refresh auto preview to reflect new order + unmatched names
                          const previewRes = await fetch("/api/ppt/auto-generate");
                          const previewData = await previewRes.json();
                          if (!previewData.error) {
                            setAutoPreview(previewData);
                            setUnmatchedSeats(previewData.unmatchedSeats || []);
                          }
                        }
                      } catch {
                        toast.error("Failed to upload seating file");
                      } finally {
                        setUploadingSeating(false);
                        if (seatingInputRef.current) seatingInputRef.current.value = "";
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => seatingInputRef.current?.click()}
                    disabled={uploadingSeating}
                  >
                    {uploadingSeating ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />}
                    {seatingInfo?.uploadedAt ? "Replace File" : "Upload Excel"}
                  </Button>
                  {seatingInfo?.uploadedAt && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-500 hover:text-red-600"
                      onClick={async () => {
                        await fetch("/api/ppt/seating-arrangement", { method: "DELETE" });
                        setSeatingInfo(null);
                        toast.success("Seating arrangement removed — using alphabetical order");
                        const previewRes = await fetch("/api/ppt/auto-generate");
                        const previewData = await previewRes.json();
                        if (!previewData.error) setAutoPreview(previewData);
                      }}
                    >
                      <Trash2 className="h-4 w-4 mr-1" /> Remove
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Weekly Presentation Slides */}
          <Card>
            <CardContent className="pt-5">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">Weekly Presentation Slides</h2>
              <p className="text-xs text-gray-500 mb-3">
                {seatingInfo?.uploadedAt
                  ? `${allNames.length} active members ordered by seating arrangement (${seatingInfo.totalSeats} seats).`
                  : `All ${allNames.length} active members will get a presentation slide (name, company, category + 30s countdown).`}
                {" "}New members added to the system are <span className="font-medium text-green-600">automatically included</span> — just click Auto Generate PPT.
              </p>
              <div className="flex items-end gap-3 mb-4">
                <div>
                  <Label className="text-xs text-gray-500">Limit slides (0 = all members)</Label>
                  <Input type="number" className="mt-1 w-32" min={0} max={allNames.length} value={weeklySlideCount}
                    onChange={(e) => {
                      const count = Math.min(parseInt(e.target.value) || 0, allNames.length);
                      setWeeklySlideCount(count);
                      setWeeklyMembers(count > 0 ? allNames.slice(0, count) : []);
                    }} placeholder="0 (all)" />
                </div>
                <p className="text-xs text-gray-400 pb-2">
                  {weeklySlideCount > 0 ? `${weeklySlideCount} of ${allNames.length} members` : `All ${allNames.length} members`}
                </p>
              </div>
              {autoPreview?.members && autoPreview.members.length > 0 && (
                <div className="space-y-1 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                  <div className="grid grid-cols-12 gap-2 px-3 py-1.5 bg-gray-50 dark:bg-gray-800/50 text-[10px] text-gray-500 uppercase tracking-wider font-medium sticky top-0">
                    <div className="col-span-1">#</div>
                    <div className="col-span-4">Name</div>
                    <div className="col-span-4">Company</div>
                    <div className="col-span-3">Category</div>
                  </div>
                  {(weeklySlideCount > 0 ? autoPreview.members.slice(0, weeklySlideCount) : autoPreview.members).map((m: any, i: number) => (
                    <div key={i} className="grid grid-cols-12 gap-2 px-3 py-1.5 text-sm border-t border-gray-100 dark:border-gray-800">
                      <div className="col-span-1 text-gray-400 text-xs">{i + 1}</div>
                      <div className="col-span-4 text-gray-900 dark:text-white font-medium">{m.firstName} {m.lastName}</div>
                      <div className="col-span-4 text-gray-500 text-xs">{m.company || "—"}</div>
                      <div className="col-span-3 text-gray-500 text-xs">{m.category || "—"}</div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ═══ MANUAL BUILDER MODE ═══ */}
      {mode === "manual" && (
      <>

      {/* Seating Arrangement Upload (Manual Builder) */}
      <Card>
        <CardContent className="pt-5 pb-5">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Seating Arrangement</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Upload the monthly seating arrangement Excel file to order weekly presentation slides by seat number.
              </p>
              {seatingInfo?.uploadedAt && (
                <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  {seatingInfo.fileName} — {seatingInfo.totalSeats} seats — uploaded {new Date(seatingInfo.uploadedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </p>
              )}
              {!seatingInfo?.uploadedAt && (
                <p className="text-xs text-amber-600 mt-1">No seating file uploaded — slides will use alphabetical order.</p>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                ref={seatingInputRef}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploadingSeating(true);
                  try {
                    const fd = new FormData();
                    fd.append("file", file);
                    const res = await fetch("/api/ppt/seating-arrangement", { method: "POST", body: fd });
                    const data = await res.json();
                    if (data.error) {
                      toast.error(data.error);
                    } else {
                      setSeatingInfo(data);
                      toast.success(`Seating arrangement loaded: ${data.totalSeats} seats from ${data.fileName}`);
                      // Refresh member names to reflect new seating order
                      const membersRes = await fetch("/api/ppt/members");
                      const membersData = await membersRes.json();
                      setAllNames(membersData.names || []);
                    }
                  } catch {
                    toast.error("Failed to upload seating file");
                  } finally {
                    setUploadingSeating(false);
                    if (seatingInputRef.current) seatingInputRef.current.value = "";
                  }
                }}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => seatingInputRef.current?.click()}
                disabled={uploadingSeating}
              >
                {uploadingSeating ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />}
                {seatingInfo?.uploadedAt ? "Replace File" : "Upload Excel"}
              </Button>
              {seatingInfo?.uploadedAt && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-500 hover:text-red-600"
                  onClick={async () => {
                    await fetch("/api/ppt/seating-arrangement", { method: "DELETE" });
                    setSeatingInfo(null);
                    toast.success("Seating arrangement removed — using alphabetical order");
                    // Refresh member names to revert to alphabetical
                    const membersRes = await fetch("/api/ppt/members");
                    const membersData = await membersRes.json();
                    setAllNames(membersData.names || []);
                  }}
                >
                  <Trash2 className="h-4 w-4 mr-1" /> Remove
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Auto-fill from DB */}
      <Card>
        <CardContent className="pt-5 pb-5">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Quick Fill from Database</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {allNames.length} active members loaded
                  {seatingInfo?.uploadedAt ? " (ordered by seating arrangement)" : ""}.
                  {" "}New members added to the system will appear after refreshing.
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="text-gray-500 hover:text-gray-700 flex-shrink-0"
                onClick={async () => {
                  await refreshMembers();
                  toast.success("Member list refreshed");
                }}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1" />
                Refresh List
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              {/* Sync only new/missing members */}
              {(() => {
                const weeklyTemplateSlides = meetingConfig.filter((s) => s.template === "weekly_presentation");
                const existingNames = new Set<string>();
                for (const slide of weeklyTemplateSlides) {
                  const slideCards = ((meetingData.slides[slide.id] as Record<string, unknown>)?._cards as Record<string, string>[] | undefined);
                  if (slideCards) {
                    for (const c of slideCards) {
                      if (c.name) existingNames.add(c.name);
                    }
                  }
                }
                const newMembers = allNames.filter((n) => !existingNames.has(n));
                if (newMembers.length === 0) return null;
                return (
                  <Button
                    size="sm"
                    className="bg-green-600 hover:bg-green-700 text-white"
                    onClick={() => {
                      if (weeklyTemplateSlides.length === 0) {
                        toast.error("Weekly presentation slide not found in config");
                        return;
                      }
                      const updated = { ...meetingData };
                      for (const slide of weeklyTemplateSlides) {
                        const isRnT = slide.id.toLowerCase().includes("referral") || slide.id.toLowerCase().includes("testimonial");
                        const timer = isRnT ? "15" : "30";
                        const existingCards: Record<string, string>[] = (((updated.slides[slide.id] as Record<string, unknown>)?._cards) as Record<string, string>[] | undefined) || [];
                        const allCards = [...existingCards];
                        for (const name of newMembers) {
                          const member = membersList.find((m: any) => `${m.firstName} ${m.lastName}`.trim() === name);
                          const profile = member?.profile;
                          allCards.push({
                            name,
                            company: profile?.companyName || member?.company || "",
                            business_type: profile?.presentingCategory || member?.category || "",
                            photo: profile?.memberPhotoUrl || "",
                            company_logo: profile?.companyLogoUrl || "",
                            video_path: profile?.productServiceVideo || "",
                            timer,
                            next_presenter: "",
                          });
                        }
                        // Recalculate next_presenter chain for all cards
                        for (let idx = 0; idx < allCards.length; idx++) {
                          allCards[idx] = { ...allCards[idx], next_presenter: allCards[(idx + 1) % allCards.length]?.name || "" };
                        }
                        if (!updated.slides[slide.id]) updated.slides[slide.id] = {};
                        (updated.slides[slide.id] as Record<string, unknown>)._cards = allCards;
                      }
                      setMeetingData(updated);
                      api.post("save", updated).then(() => {
                        toast.success(`${newMembers.length} new member(s) added to Weekly + R&T slides: ${newMembers.join(", ")}`);
                      }).catch(() => toast.error("Save failed"));
                    }}
                  >
                    <UserPlus className="h-4 w-4 mr-1" />
                    Sync {newMembers.length} New Member{newMembers.length !== 1 ? "s" : ""}
                  </Button>
                );
              })()}

              {/* Replace-all button */}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (allNames.length === 0) {
                    toast.error("No members found");
                    return;
                  }
                  const weeklySlides = meetingConfig.filter((s) => s.template === "weekly_presentation");
                  if (weeklySlides.length === 0) {
                    toast.error("Weekly presentation slide not found in config");
                    return;
                  }
                  const updated = { ...meetingData };
                  let filledSlides = 0;
                  for (const slide of weeklySlides) {
                    const isRnT = slide.id.toLowerCase().includes("referral") || slide.id.toLowerCase().includes("testimonial");
                    const timer = isRnT ? "15" : "30";
                    const memberCards = allNames.map((name, i) => {
                      const member = membersList.find((m: any) => `${m.firstName} ${m.lastName}`.trim() === name);
                      const profile = member?.profile;
                      return {
                        name,
                        company: profile?.companyName || member?.company || "",
                        business_type: profile?.presentingCategory || member?.category || "",
                        photo: profile?.memberPhotoUrl || "",
                        company_logo: profile?.companyLogoUrl || "",
                        video_path: profile?.productServiceVideo || "",
                        timer,
                        next_presenter: allNames[i + 1] || allNames[0],
                      };
                    });
                    if (!updated.slides[slide.id]) updated.slides[slide.id] = {};
                    (updated.slides[slide.id] as Record<string, unknown>)._cards = memberCards;
                    filledSlides++;
                  }
                  setMeetingData(updated);
                  api.post("save", updated).then(() => {
                    toast.success(`${allNames.length} members filled into ${filledSlides} slide section(s) — Weekly + R&T`);
                  }).catch(() => toast.error("Save failed"));
                }}
              >
                <Zap className="h-4 w-4 mr-1" />
                Refill All {allNames.length} Members
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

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

      {/* STEP 2: Choose Slide / Edit Slide */}
      {!selectedSlideDef ? (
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
              {filteredSlides.map((slide) => {
                const slideData = meetingData.slides[slide.id] as Record<string, unknown> | undefined;
                const hasCards = slideData && Array.isArray(slideData._cards) && (slideData._cards as unknown[]).length > 0;
                return (
                  <button
                    key={slide.id}
                    onClick={() => selectSlide(slide.id)}
                    className="text-left p-3 rounded-lg border-2 transition-all border-gray-200 dark:border-gray-700 hover:border-bni-red hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      {slide.label}
                    </p>
                    <div className="flex items-center justify-between mt-1">
                      <p className="text-[10px] text-bni-red uppercase tracking-wider">
                        {slide.section}
                      </p>
                      {hasCards && (
                        <span className="text-[10px] bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-1.5 py-0.5 rounded-full font-medium">
                          saved
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : (() => {
        const hasPersonList = selectedSlideDef.fields.some((f) => f.type === "person_list" || f.type === "committee_rows");
        const isWeekly = selectedSlideDef.template === "weekly_presentation";
        const isMulti = selectedSlideDef.multi === true;
        const isGrid = hasPersonList || (isMulti && !isWeekly);

        return (
        <Card className="border-l-4 border-l-bni-red">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <span className="bg-bni-red text-white w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold">
                  2
                </span>
                <FileText className="h-4 w-4" />
                {selectedSlideDef.label}
              </CardTitle>
              <Button variant="outline" size="sm" onClick={resetSlide}>
                <ArrowLeft className="h-3 w-3 mr-1" />
                Back to Slides
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {isGrid
                ? "Add members below. Max 10 per slide — extra overflow to new slides automatically."
                : isWeekly
                ? "Each person gets their own slide with a countdown timer."
                : "Fill in the slide details below."}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {isGrid ? (
              hasPersonList ? (
                <CommitteeEditor
                  card={cards[0] || {}}
                  fields={selectedSlideDef.fields}
                  allNames={allNames}
                  memberPhotoMap={memberPhotoMap}
                  onUpdate={(key, value) => updateCard(0, key, value)}
                  onFileUpload={async (file, personIndex, people, fieldKey) => {
                    const fd = new FormData();
                    fd.append("file", file);
                    try {
                      const res = await fetch("/api/ppt?action=upload", { method: "POST", body: fd });
                      const data = await res.json();
                      if (data.path) {
                        const updated = [...people];
                        updated[personIndex] = { ...updated[personIndex], photo: data.path };
                        updateCard(0, fieldKey, JSON.stringify(updated));
                      } else if (data.error) {
                        toast.error(data.error);
                      }
                    } catch {
                      toast.error("Upload failed");
                    }
                  }}
                />
              ) : (
                <MultiPersonEditor
                  people={cards}
                  fields={selectedSlideDef.fields.filter((f) => f.key !== "title")}
                  allNames={allNames}
                  memberPhotoMap={memberPhotoMap}
                  onChange={(updated) => setCards(updated.length > 0 ? updated : [{}])}
                  onFileUpload={async (file, personIndex, fieldKey) => {
                    const fd = new FormData();
                    fd.append("file", file);
                    try {
                      const res = await fetch("/api/ppt?action=upload", { method: "POST", body: fd });
                      const data = await res.json();
                      if (data.path) {
                        const updated = [...cards];
                        updated[personIndex] = { ...updated[personIndex], [fieldKey]: data.path };
                        setCards(updated);
                      } else if (data.error) {
                        toast.error(data.error);
                      }
                    } catch {
                      toast.error("Upload failed");
                    }
                  }}
                />
              )
            ) : isWeekly ? (
              <>
                {cards.map((card, cardIndex) => (
                  <WeeklyPresentationCard
                    key={cardIndex}
                    index={cardIndex}
                    card={card}
                    allNames={allNames}
                    onUpdate={updateCard}
                    onRemove={removeCard}
                    onFileUpload={handleFileUpload}
                    canRemove={cards.length > 1}
                  />
                ))}
                <button
                  onClick={addCard}
                  className="w-full py-2.5 border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 rounded-lg hover:border-gray-400 dark:hover:border-gray-500 transition-colors text-sm"
                >
                  <Plus className="h-4 w-4 inline mr-1" />
                  Add Another Presenter
                </button>
              </>
            ) : (
              <CardEntry
                index={0}
                card={cards[0] || {}}
                fields={selectedSlideDef.fields}
                selectedName={selectedName}
                allNames={allNames}
                memberPhotoMap={memberPhotoMap}
                onUpdate={updateCard}
                onRemove={removeCard}
                onFileUpload={handleFileUpload}
                canRemove={false}
              />
            )}

            {/* Action buttons */}
            <div className="flex flex-wrap gap-3">
              <Button onClick={saveCards} disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Save className="h-4 w-4 mr-2" />
                )}
                Save Cards
              </Button>
            </div>
          </CardContent>
        </Card>
        );
      })()}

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
                    {s.hasPersonField
                      ? `${s.peopleCount} member${s.peopleCount !== 1 ? "s" : ""}`
                      : `${s.count} card${s.count > 1 ? "s" : ""}`}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      </>
      )}

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 lg:left-64 bg-white dark:bg-gray-900 border-t-2 border-bni-red px-6 py-3 flex items-center justify-center gap-4 z-40">
        <span className="text-sm text-muted-foreground">
          {totalCards} card{totalCards !== 1 ? "s" : ""} across {summary.length} slide
          {summary.length !== 1 ? "s" : ""}
        </span>
        <div className="flex items-center gap-3">
          <Button onClick={generatePPT} disabled={generating} size="lg">
            {generating ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Download className="h-4 w-4 mr-2" />
            )}
            {generating ? "Generating..." : "Save & Generate PPT"}
          </Button>
          {generating && (
            <span className="text-xs text-muted-foreground tabular-nums">{genStatusLine}</span>
          )}
        </div>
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
  allNames: string[];
  onUpdate: (index: number, key: string, value: string) => void;
  onRemove: (index: number) => void;
  onFileUpload: (index: number, key: string, file: File) => void;
  canRemove: boolean;
  memberPhotoMap?: Record<string, string>;
}

function CardEntry({
  index,
  card,
  fields,
  selectedName,
  allNames,
  onUpdate,
  onRemove,
  onFileUpload,
  canRemove,
  memberPhotoMap,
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
          // Name fields get a member dropdown
          if (isNameField && allNames.length > 0) {
            return (
              <div key={field.key}>
                <Label className="text-xs text-muted-
                
                
                
                
                foreground uppercase tracking-wider">
                  {field.label}
                </Label>
                <Select
                  value={displayValue || ""}
                  onValueChange={(v) => onUpdate(index, field.key, v)}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder={`Select ${field.label.toLowerCase()}`} />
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
            );
          }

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

        if (field.type === "person_list" || field.type === "committee_rows") {
          let people: { name: string; role?: string; photo?: string }[] = [];
          try {
            const raw = card[field.key];
            if (raw) people = JSON.parse(raw);
          } catch {
            people = [];
          }
          if (!Array.isArray(people)) people = [];

          return (
            <div key={field.key}>
              <Label className="text-xs text-gray-500">{field.label}</Label>
              <div className="mt-1">
                <PersonListEditor
                  people={people}
                  allNames={allNames}
                  showRole={field.person_fields?.includes("role") ?? true}
                  memberPhotoMap={memberPhotoMap}
                  onChange={(updated) =>
                    onUpdate(index, field.key, JSON.stringify(updated))
                  }
                  onFileUpload={async (file, personIndex) => {
                    const fd = new FormData();
                    fd.append("file", file);
                    try {
                      const res = await fetch("/api/ppt?action=upload", { method: "POST", body: fd });
                      const data = await res.json();
                      if (data.path) {
                        const updated = [...people];
                        updated[personIndex] = { ...updated[personIndex], photo: data.path };
                        onUpdate(index, field.key, JSON.stringify(updated));
                      } else if (data.error) {
                        toast.error(data.error);
                      }
                    } catch {
                      toast.error("Upload failed");
                    }
                  }}
                />
              </div>
            </div>
          );
        }

        if (field.type === "visitor_list") {
          let visitors: { visitor_name: string; invited_by: string }[] = [];
          try {
            const raw = card[field.key];
            if (raw) visitors = JSON.parse(raw);
          } catch {
            visitors = [];
          }
          if (!Array.isArray(visitors)) visitors = [];

          return (
            <div key={field.key}>
              <Label className="text-xs text-gray-500">{field.label}</Label>
              <div className="mt-1">
                <VisitorListEditor
                  visitors={visitors}
                  allNames={allNames}
                  onChange={(updated) =>
                    onUpdate(index, field.key, JSON.stringify(updated))
                  }
                />
              </div>
            </div>
          );
        }

        if (field.type === "stat_list") {
          let stats: { value: string; label: string }[] = [];
          try {
            const raw = card[field.key];
            if (raw) stats = JSON.parse(raw);
          } catch {
            stats = [];
          }
          if (!Array.isArray(stats)) stats = [];

          return (
            <div key={field.key}>
              <Label className="text-xs text-gray-500">{field.label}</Label>
              <div className="mt-1">
                <StatListEditor
                  stats={stats}
                  onChange={(updated) =>
                    onUpdate(index, field.key, JSON.stringify(updated))
                  }
                />
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}

// ── Committee Editor Component ──────────────────────────────────

interface CommitteeEditorProps {
  card: Record<string, string>;
  fields: SlideField[];
  allNames: string[];
  onUpdate: (key: string, value: string) => void;
  onFileUpload: (file: File, personIndex: number, people: { name: string; role?: string; photo?: string }[], fieldKey: string) => void;
  memberPhotoMap?: Record<string, string>;
}

function CommitteeEditor({ card, fields, allNames, onUpdate, onFileUpload, memberPhotoMap }: CommitteeEditorProps) {
  const titleField = fields.find((f) => f.key === "title");
  const peopleField = fields.find((f) => f.type === "person_list" || f.type === "committee_rows");
  const fieldKey = peopleField?.key || "people";
  const perSlide = peopleField?.count ? Math.min(peopleField.count, 10) : 10;
  const perRow = Math.min(5, perSlide);
  const showRole = peopleField?.person_fields?.includes("role") ?? false;

  // Parse people from JSON string
  let people: { name: string; role?: string; photo?: string }[] = [];
  try {
    const raw = card[fieldKey];
    if (raw) people = JSON.parse(raw);
  } catch {
    people = [];
  }
  if (!Array.isArray(people)) people = [];

  const totalSlides = Math.max(1, Math.ceil(people.length / perSlide));

  return (
    <div className="space-y-4">
      {/* Title field */}
      {titleField && (
        <div>
          <Label className="text-xs text-muted-foreground uppercase tracking-wider">
            {titleField.label}
          </Label>
          <Input
            className="mt-1"
            placeholder={titleField.placeholder || ""}
            value={card[titleField.key] ?? titleField.default ?? ""}
            onChange={(e) => onUpdate(titleField.key, e.target.value)}
          />
        </div>
      )}

      {/* Person list */}
      <div>
        <Label className="text-xs text-muted-foreground uppercase tracking-wider">
          {peopleField?.label || "Members"}
        </Label>
        <div className="mt-1">
          <PersonListEditor
            people={people}
            allNames={allNames}
            showRole={showRole}
            memberPhotoMap={memberPhotoMap}
            onChange={(updated) => onUpdate(fieldKey, JSON.stringify(updated))}
            onFileUpload={(file, personIndex) => onFileUpload(file, personIndex, people, fieldKey)}
          />
        </div>
      </div>

      {/* Layout preview */}
      {people.length > 0 && (
        <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-3 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Slide Layout Preview</p>
          {Array.from({ length: totalSlides }, (_, slideIdx) => {
            const slideMembers = people.slice(slideIdx * perSlide, (slideIdx + 1) * perSlide);
            const rows: { name: string; role?: string; photo?: string }[][] = [];
            for (let r = 0; r < slideMembers.length; r += perRow) {
              rows.push(slideMembers.slice(r, r + perRow));
            }
            return (
              <div key={slideIdx} className="border border-gray-200 dark:border-gray-700 rounded-md p-2">
                <p className="text-[10px] text-muted-foreground mb-1.5">
                  Slide {slideIdx + 1}{totalSlides > 1 ? ` of ${totalSlides}` : ""}
                </p>
                <div className="space-y-1.5">
                  {rows.map((row, rowIdx) => (
                    <div key={rowIdx} className="flex gap-1">
                      {row.map((p, i) => (
                        <div
                          key={i}
                          className="flex-1 bg-bni-red/10 border border-bni-red/30 rounded px-1.5 py-1 text-center"
                        >
                          <p className="text-[10px] font-medium text-gray-900 dark:text-gray-100 truncate">
                            {p.name || "—"}
                          </p>
                          {p.role && (
                            <p className="text-[9px] text-bni-red truncate">{p.role}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          <p className="text-[10px] text-muted-foreground">
            {people.length} member{people.length !== 1 ? "s" : ""} across {totalSlides} slide{totalSlides !== 1 ? "s" : ""} ({perRow} per row, max {perSlide} per slide)
          </p>
        </div>
      )}
    </div>
  );
}
