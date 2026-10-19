"use client";
import { DeckWarnings } from "@/components/ppt/DeckWarnings";

import { useState, useEffect, useCallback, useRef, useMemo, useContext } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { PptNumberingRefreshError, refreshPptChapterReads } from "@/lib/ppt/refresh-chapter-reads";
import Link from "next/link";
import { useParams } from "next/navigation";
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
import { usePptGenerationJob } from "@/hooks/usePptGenerationJob";
import { PptGenerationProgress } from "@/components/ppt/PptGenerationProgress";
import { isPptMeetingDate } from "@/lib/ppt/generation-progress";
import {
  clearPptBuilderJobPointer,
  createPptBuilderJobPointer,
  persistPptBuilderJobPointer,
  usePptBuilderJobResume,
} from "@/hooks/usePptBuilderJobResume";
import { PersonListEditor } from "@/components/ppt/PersonListEditor";
import { VisitorListEditor } from "@/components/ppt/VisitorListEditor";
import { StatListEditor } from "@/components/ppt/StatListEditor";
import { MultiPersonEditor } from "@/components/ppt/MultiPersonEditor";
import { WeeklyPresentationCard } from "@/components/ppt/WeeklyPresentationCard";

// Builder field schemas are read from the renderer's authenticated schema route.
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
  order?: number;
  label: string;
  section: string;
  template: string | null;
  multi?: boolean;
  recurring_group?: string | null;
  fields: SlideField[];
}

interface MeetingData {
  slides: Record<string, Record<string, unknown>>;
  enabled: Record<string, boolean>;
}

// ── Main Component ───────────────────────────────────────────────

export default function PPTBuilderPage() {
  const { selectedChapterId } = useChapterContext();
  const { chapterSlug } = useParams<{ chapterSlug: string }>();
  const { data: membersData, refetch: refetchMembers } = useMembers(selectedChapterId, { status: "ACTIVE", limit: 100 });
  const pptJob = usePptGenerationJob();
  const { clearProgress: clearJobProgress, resume: resumeJob } = pptJob;
  const queryClient = useContext(QueryClientContext);
  const completionEpoch = useRef(0);
  const refreshController = useRef<AbortController | null>(null);
  const [numberingRefreshError, setNumberingRefreshError] = useState<string | null>(null);
  useEffect(() => () => {
    completionEpoch.current += 1;
    refreshController.current?.abort();
  }, []);
  const clearPptProgress = useCallback(() => {
    completionEpoch.current += 1;
    refreshController.current?.abort();
    setNumberingRefreshError(null);
    clearJobProgress();
  }, [clearJobProgress]);
  const refreshAutoReads = useCallback(async (chapterId: string, epoch: number, jobId: string, explicitAdmission = false) => {
    const requireCurrent = () => {
      if (completionEpoch.current !== epoch) throw new DOMException("Operation aborted", "AbortError");
    };
    requireCurrent();
    refreshController.current?.abort();
    const controller = new AbortController();
    refreshController.current = controller;
    try {
      await refreshPptChapterReads(queryClient, chapterId, controller.signal, jobId, { explicitAdmission });
      requireCurrent();
    } catch (error) {
      requireCurrent();
      if (error instanceof PptNumberingRefreshError) setNumberingRefreshError(error.message);
      throw error;
    }
  }, [queryClient]);
  const resumeBuilderJob = useCallback(async (storageKey: string, scope: { chapterId: string; meetingDate: string }) => {
    const epoch = ++completionEpoch.current;
    refreshController.current?.abort();
    const result = await resumeJob(storageKey, scope);
    // The durable flow identity matters: a manual/custom deck cannot publish
    // the chapter's physical order, even when its job is READY.
    if (result && storageKey.endsWith(":auto")) await refreshAutoReads(scope.chapterId, epoch, result.jobId);
    return result;
  }, [resumeJob, refreshAutoReads]);

  const [meetingConfig, setMeetingConfig] = useState<SlideDef[]>([]);
  const [meetingData, setMeetingData] = useState<MeetingData>({ slides: {}, enabled: {} });
  const [draftWarnings, setDraftWarnings] = useState<import("@/lib/ppt/jobs/types").PptJobWarning[]>([]);
  const [draftRevision, setDraftRevision] = useState(0);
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

  useEffect(() => {
    const members = membersData?.data ?? [];
    setMembersList(members);
    setAllNames(members.map((member) => `${member.firstName} ${member.lastName}`.trim()));
  }, [membersData]);

  /** Re-fetch the already chapter-scoped member query after a roster change. */
  const refreshMembers = useCallback(async () => {
    try {
      await refetchMembers();
    } catch {
      console.error("Failed to refresh member names");
    }
  }, [refetchMembers]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Mode: "auto" or "manual"
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [autoPreview, setAutoPreview] = useState<any>(null);
  const [meetingDate, setMeetingDate] = useState(() => {
    const d = new Date();
    return d.toISOString().split("T")[0]; // YYYY-MM-DD
  });
  usePptBuilderJobResume({
    selectedChapterId,
    meetingDate,
    mode,
    clearProgress: clearPptProgress,
    resume: resumeBuilderJob,
    setMode,
    setMeetingDate,
  });
  const [weeklySlideCount, setWeeklySlideCount] = useState(0);
  const [weeklyMembers, setWeeklyMembers] = useState<string[]>([]);

  // Step state
  const [selectedName, setSelectedName] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [selectedSlideId, setSelectedSlideId] = useState("");
  const [sectionFilter, setSectionFilter] = useState("All");
  const [cards, setCards] = useState<Record<string, string>[]>([{}]);
  const [saving, setSaving] = useState(false);
  const generating = pptJob.isGenerating;

  const selectedSlideDef = meetingConfig.find((s) => s.id === selectedSlideId);

  // Load only authenticated schema data, then load the chapter-private draft
  // when the administrative Builder is selected.
  useEffect(() => {
    if (!selectedChapterId) {
      setLoading(false);
      return;
    }
    const chapterId = selectedChapterId;
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        setError(null);
        const schemasResponse = await fetch("/api/ppt/slide-schemas");
        if (!schemasResponse.ok) throw new Error("schema");
        const schemas = await schemasResponse.json() as { data?: SlideDef[] };
        if (!cancelled) setMeetingConfig(schemas.data ?? []);

        const previewResponse = await fetch(`/api/ppt/auto-generate?chapterId=${encodeURIComponent(chapterId)}`);
        if (previewResponse.ok) {
          const preview = await previewResponse.json();
          if (!cancelled && !preview.error) {
            setAutoPreview(preview);
          }
        }

        if (mode === "manual") {
          const draftResponse = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/ppt-draft`);
          if (!draftResponse.ok) {
            toast.error("Manual Builder requires chapter administrator access.");
            if (!cancelled) setMode("auto");
            return;
          }
          const draft = await draftResponse.json() as { payload?: MeetingData; revision?: number; warnings?: import("@/lib/ppt/jobs/types").PptJobWarning[] };
          const payload = draft.payload ?? { slides: {}, enabled: {} };
          if (!cancelled) {
            setMeetingData({ slides: payload.slides ?? {}, enabled: payload.enabled ?? {} });
            setDraftRevision(draft.revision ?? 0);
            setDraftWarnings(draft.warnings ?? []);
          }
        }
      } catch {
        if (!cancelled) setError("PPT Builder data could not be loaded.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [mode, selectedChapterId]);

  const persistDraft = useCallback(async (payload: MeetingData): Promise<MeetingData> => {
    if (!selectedChapterId) throw new Error("Select a chapter first");
    const chapterId = selectedChapterId;
    const response = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/ppt-draft`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision: draftRevision, payload }),
    });
    const body = await response.json().catch(() => null) as { error?: string; payload?: MeetingData; revision?: number; warnings?: import("@/lib/ppt/jobs/types").PptJobWarning[] } | null;
    if (!response.ok || !body?.payload || typeof body.revision !== "number") {
      throw new Error(body?.error ?? "Unable to save PPT draft");
    }
    const saved = { slides: body.payload.slides ?? {}, enabled: body.payload.enabled ?? {} };
    setMeetingData(saved);
    setDraftRevision(body.revision);
    setDraftWarnings(body.warnings ?? []);
    return saved;
  }, [draftRevision, selectedChapterId]);
  // ── Name selection ──
  // ── Auto Generate ──
  const handleAutoGenerate = async () => {
    if (!isPptMeetingDate(meetingDate)) {
      toast.error("Pick a valid meeting date first");
      return;
    }
    if (!selectedChapterId) {
      toast.error("Select a chapter first");
      return;
    }
    const pointer = createPptBuilderJobPointer(
      selectedChapterId,
      meetingDate,
      "auto",
    );
    const pointerIntent = persistPptBuilderJobPointer(pointer);
    const epoch = ++completionEpoch.current;
    refreshController.current?.abort();
    setNumberingRefreshError(null);
    try {
      const result = await pptJob.submit({
        url: "/api/ppt/auto-generate",
        body: {
          meetingDate: new Date(meetingDate + "T00:00:00").toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
          }),
          weeklyMembers,
          chapterId: selectedChapterId,
        },
        storageKey: pointer.storageKey,
        chapterId: selectedChapterId,
        meetingDate,
      });
      await refreshAutoReads(selectedChapterId, epoch, result.jobId, true);
      toast.success(`ZIP ready with ${result.slidesCount} slides`);
    } catch (e) {
      if (completionEpoch.current !== epoch) return;
      clearPptBuilderJobPointer(selectedChapterId, pointer.storageKey, pointerIntent);
      toast.error("Error: " + (e instanceof Error ? e.message : "Auto-generation failed"));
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

  // Private layout assets are stored through the chapter-bound route and are
  // never replaced with renderer/static URLs in draft data.
  const uploadManagedLayoutAsset = useCallback(async (file: File): Promise<string | null> => {
    if (!selectedChapterId) {
      toast.error("Select a chapter first");
      return null;
    }
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`/api/uploads/layout-asset?chapterId=${encodeURIComponent(selectedChapterId)}`, {
      method: "POST", body: form,
    });
    const body = await response.json().catch(() => null) as { asset?: { url?: string }; error?: string } | null;
    if (!response.ok || !body?.asset?.url) {
      toast.error(body?.error ?? "Upload failed");
      return null;
    }
    return body.asset.url;
  }, [selectedChapterId]);

  const handleFileUpload = async (index: number, key: string, file: File): Promise<string | null> => {
    const url = await uploadManagedLayoutAsset(file);
    if (url) {
      updateCard(index, key, url);
      toast.success("File uploaded");
    }
    return url;
  };

  // ── Save cards ──
  const saveCards = async () => {
    if (!selectedSlideId) return;
    setSaving(true);

    const updated = structuredClone(meetingData);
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
      const saved = await persistDraft(updated);
      toast.success(`${filledCards.length} card(s) saved to "${selectedSlideDef?.label}"`);
      return saved;
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "Save failed");
      return null;
    } finally {
      setSaving(false);
    }
  };

  // ── Generate PPT ──
  const generatePPT = async () => {
    if (!isPptMeetingDate(meetingDate)) {
      toast.error("Pick a valid meeting date first");
      return;
    }
    completionEpoch.current += 1;
    refreshController.current?.abort();
    setNumberingRefreshError(null);
    let payloadForGeneration = meetingData;
    // Save current cards first, and use the response rather than stale client state.
    if (selectedSlideId) {
      const saved = await saveCards();
      if (!saved) return;
      payloadForGeneration = saved;
    }

    if (!selectedChapterId) {
      toast.error("Select a chapter first");
      return;
    }
    const pointer = createPptBuilderJobPointer(
      selectedChapterId,
      meetingDate,
      "manual",
    );
    const pointerIntent = persistPptBuilderJobPointer(pointer);
    try {
      const result = await pptJob.submit({
        url: "/api/ppt/generate-bundle",
        body: { ...payloadForGeneration, chapterId: selectedChapterId },
        storageKey: pointer.storageKey,
        chapterId: selectedChapterId,
        meetingDate,
      });
      toast.success(`ZIP ready with ${result.slidesCount} slides`);
    } catch (e) {
      clearPptBuilderJobPointer(selectedChapterId, pointer.storageKey, pointerIntent);
      toast.error("Error: " + (e instanceof Error ? e.message : "Generation failed"));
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
          <Loader2 className="h-8 w-8 motion-safe:animate-spin text-muted-foreground" />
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
      <DeckWarnings warnings={draftWarnings} />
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
      {numberingRefreshError && <p role="alert" className="text-sm text-destructive">{numberingRefreshError}</p>}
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
                    disabled={generating}
                    placeholder="Select meeting date"
                    className="mt-1"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Button onClick={handleAutoGenerate} disabled={generating} size="lg">
                    {generating ? <Loader2 className="h-4 w-4 mr-2 motion-safe:animate-spin" /> : <Zap className="h-4 w-4 mr-2" />}
                    {generating ? "Generating..." : "Auto Generate PPT"}
                  </Button>
                  {pptJob.progress.phase !== "idle" && (
                    <PptGenerationProgress progress={pptJob.progress} variant="compact" onRetry={handleAutoGenerate} />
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

          <Card>
            <CardContent className="pt-5 pb-5 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Seating Arrangement</h2>
                <p className="text-xs text-gray-500 mt-0.5">Published seating is used for weekly presenter order.</p>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/${chapterSlug}/seating`}>Manage seating</Link>
              </Button>
            </CardContent>
          </Card>
          {/* Weekly Presentation Slides */}
          <Card>
            <CardContent className="pt-5">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">Weekly Presentation Slides</h2>
              <p className="text-xs text-gray-500 mb-3">
                All {allNames.length} active members will get a presentation slide (name, company, category + 30s countdown).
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

      <Card>
        <CardContent className="pt-5 pb-5 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Seating Arrangement</h2>
            <p className="text-xs text-gray-500 mt-0.5">Manage and publish the chapter seating plan before generating a weekly deck.</p>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href={`/${chapterSlug}/seating`}>Manage seating</Link>
          </Button>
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
                  {allNames.length} active members loaded.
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
                      const updated = structuredClone(meetingData);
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
                      persistDraft(updated).then(() => {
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
                  const updated = structuredClone(meetingData);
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
                  persistDraft(updated).then(() => {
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
                    const url = await uploadManagedLayoutAsset(file);
                    if (!url) return;
                    const updated = [...people];
                    updated[personIndex] = { ...updated[personIndex], photo: url };
                    updateCard(0, fieldKey, JSON.stringify(updated));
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
                    const url = await uploadManagedLayoutAsset(file);
                    if (!url) return;
                    const updated = [...cards];
                    updated[personIndex] = { ...updated[personIndex], [fieldKey]: url };
                    setCards(updated);
                  }}
                />
              )
            ) : isWeekly ? (
              <>
                {cards.map((card, cardIndex) => (
                  <WeeklyPresentationCard
                    key={cardIndex}
                    chapterId={selectedChapterId ?? ""}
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
                  <Loader2 className="h-4 w-4 mr-2 motion-safe:animate-spin" />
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
              <Loader2 className="h-4 w-4 mr-2 motion-safe:animate-spin" />
            ) : (
              <Download className="h-4 w-4 mr-2" />
            )}
            {generating ? "Generating..." : "Save & Generate PPT"}
          </Button>
          {mode === "manual" && pptJob.progress.phase !== "idle" && (
            <PptGenerationProgress progress={pptJob.progress} variant="compact" onRetry={generatePPT} />
          )}
        </div>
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
  onFileUpload: (index: number, key: string, file: File) => Promise<string | null>;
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
                    const url = await onFileUpload(index, field.key, file);
                    if (!url) return;
                    const updated = [...people];
                    updated[personIndex] = { ...updated[personIndex], photo: url };
                    onUpdate(index, field.key, JSON.stringify(updated));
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
  onFileUpload: (file: File, personIndex: number, people: { name: string; role?: string; photo?: string }[], fieldKey: string) => Promise<void>;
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
