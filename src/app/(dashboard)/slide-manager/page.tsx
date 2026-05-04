"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
import {
  useSlideDefinitions,
  useUpdateSlide,
  useReorderSlides,
  useCreateSlide,
  useDeleteSlide,
  useCloneSlide,
  type SlideDefinition,
  type SlideRange,
} from "@/hooks/useSlideDefinitions";
import { useSlideHealth } from "@/hooks/useSlideHealth";
import type { SlideHealthRow } from "@/lib/ppt/slide-health";
import { SlideHealthPill } from "./SlideHealthPill";
import { SlideHealthBanner } from "./SlideHealthBanner";
import { SlideContentPanel } from "./SlideContentPanel";
import { applySlideUpdate } from "./applySlideUpdate";
import { buildSlideToggleHandler } from "./slideToggleHandler";
import { isEditableContent } from "./isEditableContent";
import {
  DndContext,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useDndContext,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  GripVertical,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  Eye,
  EyeOff,
  LayoutGrid,
  Database,
  Crown,
  Calculator,
  FileText,
  Users,
  Pencil,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Constants ──

const TYPE_CONFIG = {
  DESIGNATION: { label: "Designation", icon: Crown, color: "text-purple-500", bg: "bg-purple-500/10" },
  RULES_BASED: { label: "Rules Based", icon: Calculator, color: "text-amber-500", bg: "bg-amber-500/10" },
  DATA_DRIVEN: { label: "Data Driven", icon: Database, color: "text-blue-500", bg: "bg-blue-500/10" },
  STATIC: { label: "Static", icon: FileText, color: "text-slate-500", bg: "bg-slate-500/10" },
} as const;

// ── Sortable Slide Item ──

interface SortableSlideProps {
  slide: SlideDefinition;
  onToggle: (id: string, enabled: boolean) => void;
  onDelete: (id: string) => void;
  onClone: (id: string) => void;
  onEditContent: (slide: SlideDefinition) => void;
  isPending: boolean;
  isCloning: boolean;
  health?: SlideHealthRow;
  range?: SlideRange;
}

// Format a slide range as "Slide 9" / "Slides 22-24" using an en-dash.
// Returns null for ranges that shouldn't be displayed (zero or invalid).
function formatSlideRange(range: SlideRange | undefined): string | null {
  if (!range || range.start <= 0) return null;
  if (range.start === range.end) return `Slide ${range.start}`;
  return `Slides ${range.start}\u2013${range.end}`;
}

function SortableSlide({ slide, onToggle, onDelete, onClone, onEditContent, isPending, isCloning, health, range }: SortableSlideProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: slide.id,
    data: { section: slide.section },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const typeConfig = TYPE_CONFIG[slide.slideType];
  const TypeIcon = typeConfig.icon;
  const linkedRole = health?.linkedRole;
  const showHealthPill = health && health.status !== "OK";
  const hasHealthExtras = Boolean(showHealthPill || linkedRole);
  // Round 5 N3: gate covers DATA_DRIVEN AND STATIC — both are "VP/admin
  // uploads content" rows. STATIC was previously excluded which left Silver
  // Sponsor A-F video slides (seeded as STATIC, templateKey="video") with no
  // way to open the upload sheet.
  const isEditable = isEditableContent(slide);
  const hasContent = isEditable && Object.keys(slide.config ?? {}).length > 0;

  return (
    <div
      ref={setNodeRef}
      id={`slide-${slide.slideKey}`}
      style={style}
      className={cn(
        "group flex items-center gap-3 px-3 py-2.5 rounded-lg border bg-card transition-all",
        isDragging && "opacity-50 shadow-lg z-50 ring-2 ring-primary",
        !slide.isEnabled && "opacity-60"
      )}
    >
      <button
        className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <div className={cn("flex items-center justify-center w-7 h-7 rounded-md shrink-0", typeConfig.bg)}>
        <TypeIcon className={cn("h-3.5 w-3.5", typeConfig.color)} />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={cn("text-sm font-medium truncate", !slide.isEnabled && "line-through text-muted-foreground")}>
            {slide.label}
          </span>
          {slide.isCustom && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 shrink-0">
              Custom
            </Badge>
          )}
          {isEditable && (
            hasContent ? (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 h-4 shrink-0 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              >
                Content set
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 h-4 shrink-0 border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              >
                Needs content
              </Badge>
            )
          )}
        </div>
        <span className={cn("text-[10px] font-medium mt-0.5", typeConfig.color)}>{typeConfig.label}</span>
      </div>

      {hasHealthExtras && (
        <div className="flex flex-col lg:flex-row gap-1 lg:gap-2 lg:items-center shrink-0 max-w-[55%] lg:max-w-none">
          {showHealthPill && (
            <SlideHealthPill status={health!.status} issue={health!.issue} />
          )}
          {linkedRole && (
            <Link
              href={`/designations?highlight=${linkedRole.id}`}
              aria-label={`Go to role ${linkedRole.name} in Designations`}
              className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-md"
            >
              <Badge
                variant="secondary"
                className="h-6 gap-1 font-medium hover:bg-secondary/60 transition-colors duration-200"
              >
                <Users className="h-3 w-3" aria-hidden="true" />
                <span className="truncate max-w-[10rem]">{linkedRole.name}</span>
                <span className="text-muted-foreground">· {linkedRole.memberCount}</span>
              </Badge>
            </Link>
          )}
        </div>
      )}

      {/* Rendered slide position indicator. Sits just before the actions
          cluster so the eye can scan left→right (handle → title → meta →
          position → actions). Tabular numerals keep digits column-aligned
          across rows; em-dash for rows that produce no rendered slides. */}
      {(() => {
        const label = formatSlideRange(range);
        if (label) {
          return (
            <span
              className="hidden sm:inline-block shrink-0 text-[11px] tabular-nums text-muted-foreground min-w-[5.5rem] text-right"
              title={`Position in generated PPT: ${label}`}
            >
              {label}
            </span>
          );
        }
        // Show em-dash for disabled / zero-count so rows stay aligned.
        if (range && range.start === 0) {
          return (
            <span
              aria-hidden="true"
              className="hidden sm:inline-block shrink-0 text-[11px] tabular-nums text-muted-foreground/50 min-w-[5.5rem] text-right"
              title={slide.isEnabled ? "No rendered slides (empty data)" : "Disabled — not rendered"}
            >
              &mdash;
            </span>
          );
        }
        return null;
      })()}

      <div className="flex items-center gap-1.5 shrink-0">
        {isEditable && (
          <Button
            variant="ghost"
            size="sm"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onEditContent(slide)}
            disabled={isPending}
            aria-label={`Edit content for ${slide.label}`}
            className="h-11 w-11 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onClone(slide.id);
          }}
          disabled={isPending || isCloning}
          aria-label="Clone slide"
          className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-safe:transition-opacity"
        >
          <Copy className="h-3.5 w-3.5" />
        </Button>
        <Switch
          checked={slide.isEnabled}
          onCheckedChange={(checked: boolean) => onToggle(slide.id, checked)}
          disabled={isPending}
          className="scale-75"
        />
        {slide.isCustom && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onDelete(slide.id)}
            disabled={isPending}
            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Synthetic page-overflow row ──
//
// For multi-page slides (designation overflow, birthday pagination, per-member
// slides) the numbering output now contains __2, __3, … entries alongside the
// base key. This read-only row renders each overflow page so the user can see
// the exact slide number for every physical page in the generated deck.

interface PageOverflowRowProps {
  label: string;
  range: SlideRange;
}

function PageOverflowRow({ label, range }: PageOverflowRowProps) {
  return (
    <div
      className="flex items-center gap-3 px-3 py-1.5 rounded-lg border border-dashed border-muted bg-muted/20 opacity-70"
      aria-label={`Page overflow: ${label}`}
    >
      {/* Indent spacer — aligns with SortableSlide content after the grip and icon */}
      <span className="w-4 shrink-0" aria-hidden="true" />
      <span className="w-7 shrink-0" aria-hidden="true" />

      <div className="flex-1 min-w-0">
        <span className="text-[11px] text-muted-foreground truncate">{label}</span>
      </div>

      <span
        className="hidden sm:inline-block shrink-0 text-[11px] tabular-nums text-muted-foreground min-w-[5.5rem] text-right"
        title={`Page overflow position in generated PPT: Slide ${range.start}`}
      >
        {`Slide ${range.start}`}
      </span>

      {/* Filler to keep column widths aligned with SortableSlide action area */}
      <div className="flex items-center gap-1.5 shrink-0 w-[4.5rem]" aria-hidden="true" />
    </div>
  );
}

// ── Section Group ──

interface SectionGroupProps {
  section: string;
  slides: SlideDefinition[];
  onToggle: (id: string, enabled: boolean) => void;
  onDelete: (id: string) => void;
  onClone: (id: string) => void;
  onEditContent: (slide: SlideDefinition) => void;
  isPending: boolean;
  isCloning: boolean;
  healthBySlide: Map<string, SlideHealthRow>;
  numbering: Record<string, SlideRange>;
}

function SectionGroup({ section, slides, onToggle, onDelete, onClone, onEditContent, isPending, isCloning, healthBySlide, numbering }: SectionGroupProps) {
  const [collapsed, setCollapsed] = useState(false);
  const enabledCount = slides.filter((s) => s.isEnabled).length;
  const { active } = useDndContext();
  const isDragActive = active !== null;
  const { setNodeRef, isOver } = useDroppable({
    id: `section:${section}`,
    data: { section },
  });

  return (
    <div className="space-y-1">
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="flex items-center gap-2 w-full px-2 py-1.5 rounded-md hover:bg-muted/50 cursor-pointer transition-colors"
      >
        {collapsed ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        <span className="text-sm font-semibold">{section}</span>
        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 ml-auto">
          {enabledCount}/{slides.length}
        </Badge>
      </button>
      {!collapsed && (
        <div
          ref={setNodeRef}
          className={cn(
            "space-y-1 pl-2 rounded-md border border-transparent bg-transparent motion-safe:transition-[background-color,border-color] motion-safe:duration-150 motion-safe:ease-out p-1 min-h-[2.5rem]",
            isDragActive && "border-dashed border-primary/40 bg-primary/5",
            isDragActive && isOver && "border-solid border-primary bg-primary/10"
          )}
        >
          <SortableContext items={slides.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            {slides.map((slide) => {
              const baseRange = numbering[slide.slideKey];
              // Collect __2, __3, … overflow page entries emitted by the
              // numbering layer for multi-page slides (C27.2).
              const overflowRows: { key: string; range: SlideRange }[] = [];
              if (baseRange && baseRange.start > 0) {
                let page = 2;
                while (true) {
                  const overflowKey = `${slide.slideKey}__${page}`;
                  const overflowRange = numbering[overflowKey];
                  if (!overflowRange || overflowRange.start <= 0) break;
                  overflowRows.push({ key: overflowKey, range: overflowRange });
                  page++;
                }
              }
              return (
                <div key={slide.id}>
                  <SortableSlide
                    slide={slide}
                    onToggle={onToggle}
                    onDelete={onDelete}
                    onClone={onClone}
                    onEditContent={onEditContent}
                    isPending={isPending}
                    isCloning={isCloning}
                    health={healthBySlide.get(slide.slideKey)}
                    range={baseRange}
                  />
                  {overflowRows.map(({ key, range }) => (
                    <PageOverflowRow
                      key={key}
                      label={`${slide.label} (page ${key.split("__").at(-1)})`}
                      range={range}
                    />
                  ))}
                </div>
              );
            })}
          </SortableContext>
        </div>
      )}
    </div>
  );
}

// ── Add Slide Dialog ──

// Template options available when the picker is shown (STATIC slides only).
// Order is frequency-based: image_slide is the most common case (announcements,
// logos, full-bleed artwork like "Please Keep Phones on Silent"), so it's
// first and set as the default. DATA_DRIVEN/RULES_BASED are rule-coupled and
// DESIGNATION picks its template in the Designations editor — for those types
// the picker is hidden and templateKey defaults to a safe value.
const TEMPLATE_OPTIONS = [
  {
    value: "image_slide",
    label: "Image slide",
    description: "Full-bleed image (logos, announcements, custom artwork)",
  },
  {
    value: "title_only",
    label: "Title only",
    description: "Centered title card, no image",
  },
  {
    value: "text_content",
    label: "Bullet list",
    description: "Title with bullet points",
  },
  {
    value: "big_value",
    label: "Big number",
    description: "Single large metric or value",
  },
  {
    value: "blank",
    label: "Blank",
    description: "Themed background only — fill in PowerPoint after generating",
  },
] as const;

type TemplateKey = (typeof TEMPLATE_OPTIONS)[number]["value"];

// slideTypes where the user chooses the template in this dialog.
// DESIGNATION: multi_person vs single_person is set per-role in the
//              Designations editor, so we hide here and send "".
// DATA_DRIVEN / RULES_BASED: the template is tied to the rule — default to
//              title_only and hide (admins editing these know the coupling).
function showsTemplatePicker(slideType: string): boolean {
  return slideType === "STATIC";
}

// Returns the id of the last slide in a section, or "__start__" if the section is empty.
function lastSlideIdInSection(slides: SlideDefinition[], sectionName: string): string {
  const inSection = slides
    .filter((s) => s.section === sectionName)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  return inSection.length > 0 ? inSection[inSection.length - 1].id : "__start__";
}

interface AddSlideDialogProps {
  open: boolean;
  onClose: () => void;
  onAdd: (data: {
    label: string;
    slideType: string;
    section: string;
    templateKey: string;
    config?: Record<string, unknown>;
    displayOrder?: number;
  }) => void;
  sections: string[];
  isPending: boolean;
  slides: SlideDefinition[];
}

function AddSlideDialog({ open, onClose, onAdd, sections, isPending, slides }: AddSlideDialogProps) {
  const [label, setLabel] = useState("");
  const [slideType, setSlideType] = useState("STATIC");
  const [section, setSection] = useState(sections[0] || "");
  const [templateKey, setTemplateKey] = useState<TemplateKey>("image_slide");
  const [insertAfterId, setInsertAfterId] = useState<string>("__start__");

  // Re-derive defaults each time the dialog opens so stale mount-time values
  // (empty slides array) don't persist across opens.
  useEffect(() => {
    if (!open) return;
    const defaultSection = sections[0] || "";
    setSection(defaultSection);
    setInsertAfterId(lastSlideIdInSection(slides, defaultSection));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickerVisible = showsTemplatePicker(slideType);

  const handleAdd = () => {
    if (!label.trim()) return;
    // For non-STATIC types, templateKey is set elsewhere (DESIGNATION) or
    // coupled to the rule (DATA_DRIVEN/RULES_BASED). Send "" for DESIGNATION
    // per the recent API change; title_only is a safe default for the others.
    let outTemplateKey: string = templateKey;
    if (slideType === "DESIGNATION") {
      outTemplateKey = "";
    } else if (!pickerVisible) {
      outTemplateKey = "title_only";
    }

    // image_slide default: stamp full_slide=true so the uploaded image fills
    // the whole slide (matches the "Please Keep Phones on Silent" use case).
    const config: Record<string, unknown> | undefined =
      outTemplateKey === "image_slide" ? { full_slide: "true" } : undefined;

    let displayOrder: number | undefined;
    const sectionSlides = slides
      .filter((s) => s.section === section)
      .sort((a, b) => a.displayOrder - b.displayOrder);

    if (insertAfterId === "__start__") {
      if (sectionSlides.length > 0) {
        // Pass the first slide's order — the server shifts it and everything ≥ it up by 1,
        // so the new slide lands before it.
        displayOrder = sectionSlides[0].displayOrder;
      }
    } else {
      const target = slides.find((s) => s.id === insertAfterId);
      if (target) displayOrder = target.displayOrder + 1;
    }

    onAdd({
      label: label.trim(),
      slideType,
      section,
      templateKey: outTemplateKey,
      config,
      displayOrder,
    });
    setLabel("");
    setTemplateKey("image_slide");
    // section and insertAfterId are re-derived by the useEffect on next open.
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Custom Slide</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Slide Name</Label>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g., Special Announcement" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={slideType} onValueChange={setSlideType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
                    <SelectItem key={key} value={key}>{cfg.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Section</Label>
              <Select value={section} onValueChange={(v) => {
                setSection(v);
                setInsertAfterId(lastSlideIdInSection(slides, v));
              }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {sections.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="insert-after-select">Insert after</Label>
            <Select value={insertAfterId} onValueChange={setInsertAfterId}>
              <SelectTrigger id="insert-after-select"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__start__">— Beginning of section —</SelectItem>
                {slides
                  .filter((s) => s.section === section)
                  .sort((a, b) => a.displayOrder - b.displayOrder)
                  .map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              New slide will be inserted immediately after the selected item.
            </p>
          </div>
          {pickerVisible && (
            <div className="space-y-2">
              <Label>Template</Label>
              <Select
                value={templateKey}
                onValueChange={(v) => setTemplateKey(v as TemplateKey)}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TEMPLATE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      <div className="flex flex-col">
                        <span className="font-medium">{opt.label}</span>
                        <span className="text-xs text-muted-foreground">{opt.description}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {templateKey === "image_slide" && (
                <p className="text-xs text-muted-foreground">
                  Upload an image in Slide Content after creating.
                </p>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleAdd} disabled={!label.trim() || isPending}>
            {isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            Add Slide
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ──

export default function SlideManagerPage() {
  const { selectedChapterId } = useChapterContext();
  const { data, isLoading } = useSlideDefinitions(selectedChapterId, false);
  const { data: health } = useSlideHealth();
  const updateSlide = useUpdateSlide(selectedChapterId);
  const reorderSlides = useReorderSlides(selectedChapterId);
  const createSlide = useCreateSlide(selectedChapterId);
  const deleteSlide = useDeleteSlide(selectedChapterId);
  const cloneSlide = useCloneSlide(selectedChapterId);

  const healthBySlide = useMemo(
    () => new Map((health?.rows ?? []).map((r) => [r.slideId, r])),
    [health]
  );

  const handleScrollToFirstIssue = useCallback(() => {
    const firstIssue = (health?.rows ?? []).find((r) => r.status !== "OK");
    if (!firstIssue) return;
    const el = document.getElementById(`slide-${firstIssue.slideId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [health]);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [showDisabled, setShowDisabled] = useState(true);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [localSlides, setLocalSlides] = useState<SlideDefinition[] | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [contentSlide, setContentSlide] = useState<SlideDefinition | null>(null);

  // Use local state for drag-and-drop (save on explicit action)
  const slides = localSlides ?? data?.data ?? [];
  const sections = data?.sections ?? [];
  const numbering = data?.numbering ?? {};

  // Sync from server when data changes and no local edits
  const serverSlides = data?.data;
  if (serverSlides && !localSlides && !hasUnsavedChanges) {
    // Will be used on next render via slides variable
  }

  // Initialize local state from server
  const initLocalState = useCallback(() => {
    if (serverSlides) {
      setLocalSlides([...serverSlides]);
    }
  }, [serverSlides]);

  // If we don't have local state yet and server data arrived, initialize
  if (!localSlides && serverSlides) {
    setLocalSlides([...serverSlides]);
  }

  // Filtered and grouped slides
  const filteredSlides = useMemo(() => {
    let filtered = slides;
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter((s) =>
        s.label.toLowerCase().includes(q) || s.section.toLowerCase().includes(q) || s.slideKey.toLowerCase().includes(q)
      );
    }
    if (typeFilter !== "all") {
      filtered = filtered.filter((s) => s.slideType === typeFilter);
    }
    if (!showDisabled) {
      filtered = filtered.filter((s) => s.isEnabled);
    }
    return filtered;
  }, [slides, search, typeFilter, showDisabled]);

  // Group by section preserving order
  const groupedSlides = useMemo(() => {
    const groups: { section: string; slides: SlideDefinition[] }[] = [];
    const sectionMap = new Map<string, SlideDefinition[]>();

    for (const slide of filteredSlides) {
      if (!sectionMap.has(slide.section)) {
        sectionMap.set(slide.section, []);
        groups.push({ section: slide.section, slides: sectionMap.get(slide.section)! });
      }
      sectionMap.get(slide.section)!.push(slide);
    }
    return groups;
  }, [filteredSlides]);

  // Stats
  const totalEnabled = slides.filter((s) => s.isEnabled).length;
  const totalSlides = slides.length;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || !localSlides) return;

    const oldIndex = localSlides.findIndex((s) => s.id === active.id);
    if (oldIndex === -1) return;

    // Resolve drop target: either an item (SortableItem id) or a section
    // container (id prefixed with "section:").
    let targetSection: string;
    let newIndex: number;
    const overId = String(over.id);

    if (overId.startsWith("section:")) {
      targetSection = overId.slice("section:".length);
      // Append at the end of that section.
      const lastIndexInSection = localSlides
        .map((s, i) => ({ section: s.section, i }))
        .filter((e) => e.section === targetSection)
        .map((e) => e.i)
        .pop();
      newIndex = lastIndexInSection !== undefined ? lastIndexInSection + 1 : localSlides.length;
      if (newIndex > oldIndex) newIndex--; // account for removal
    } else {
      if (active.id === over.id) return;
      const dstSlide = localSlides.find((s) => s.id === over.id);
      if (!dstSlide) return;
      targetSection = dstSlide.section;
      newIndex = localSlides.findIndex((s) => s.id === over.id);
    }

    if (newIndex === -1) return;
    if (oldIndex === newIndex && localSlides[oldIndex].section === targetSection) return;

    const updated = [...localSlides];
    const [moved] = updated.splice(oldIndex, 1);
    const movedWithSection = { ...moved, section: targetSection };
    updated.splice(newIndex, 0, movedWithSection);

    // Update display order
    const reordered = updated.map((s, i) => ({ ...s, displayOrder: i + 1 }));
    setLocalSlides(reordered);
    setHasUnsavedChanges(true);
  };

  // Post-deploy fix #5: toggling enable/disable used to mutate local state
  // only; users had to click "Save Changes" to persist (and reportedly
  // didn't realise that). Now the toggle is a synchronous write — local
  // state updates optimistically and the API call fires immediately, with
  // rollback on failure. Implementation in `./slideToggleHandler.ts` so the
  // logic is testable in isolation.
  const handleToggle = buildSlideToggleHandler({
    slides: localSlides,
    setSlides: setLocalSlides,
    updateSlideAsync: (args) => updateSlide.mutateAsync(args),
  });

  const handleDelete = async (slideId: string) => {
    try {
      await deleteSlide.mutateAsync(slideId);
      if (localSlides) {
        setLocalSlides(localSlides.filter((s) => s.id !== slideId));
      }
    } catch {
      // Error handled by mutation
    }
  };

  const handleSave = async () => {
    if (!localSlides) return;

    try {
      // Save order
      await reorderSlides.mutateAsync(localSlides.map((s) => s.id));

      // Save enable/disable + section changes
      const original = data?.data ?? [];
      const originalMap = new Map(original.map((s) => [s.id, s]));
      const updates = localSlides
        .filter((s) => {
          const orig = originalMap.get(s.id);
          return orig && (orig.isEnabled !== s.isEnabled || orig.section !== s.section);
        })
        .map((s) =>
          updateSlide.mutateAsync({
            slideId: s.id,
            isEnabled: s.isEnabled,
            section: s.section,
          })
        );

      await Promise.all(updates);
      setHasUnsavedChanges(false);
    } catch {
      // Error handled by mutation
    }
  };

  const handleDiscard = () => {
    initLocalState();
    setHasUnsavedChanges(false);
  };

  const handleAddSlide = async (slideData: {
    label: string;
    slideType: string;
    section: string;
    templateKey: string;
    config?: Record<string, unknown>;
    displayOrder?: number;
  }) => {
    await createSlide.mutateAsync(slideData);
    // After creating, reset local state to pick up new slide from server
    setLocalSlides(null);
    setHasUnsavedChanges(false);
  };

  const handleClone = async (slideId: string) => {
    try {
      await cloneSlide.mutateAsync(slideId);
      // After cloning, reset local state to pick up the new slide from server
      setLocalSlides(null);
      setHasUnsavedChanges(false);
    } catch {
      // Error handled by mutation
    }
  };

  const isPending = updateSlide.isPending || reorderSlides.isPending || deleteSlide.isPending;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Slide Manager</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your meeting presentation slides. Drag to reorder, toggle to enable/disable.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setAddDialogOpen(true)} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Add Slide
          </Button>
          {hasUnsavedChanges && (
            <>
              <Button variant="ghost" size="sm" onClick={handleDiscard} disabled={isPending}>
                Discard
              </Button>
              <Button size="sm" onClick={handleSave} disabled={isPending} className="gap-1.5">
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Changes
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Stats Bar */}
      <div className="flex items-center gap-4 text-sm">
        <div className="flex items-center gap-1.5">
          <Eye className="h-4 w-4 text-emerald-500" />
          <span className="font-medium">{totalEnabled}</span>
          <span className="text-muted-foreground">active</span>
        </div>
        <div className="flex items-center gap-1.5">
          <EyeOff className="h-4 w-4 text-muted-foreground" />
          <span className="font-medium">{totalSlides - totalEnabled}</span>
          <span className="text-muted-foreground">disabled</span>
        </div>
        <div className="flex items-center gap-1.5">
          <LayoutGrid className="h-4 w-4 text-muted-foreground" />
          <span className="font-medium">{totalSlides}</span>
          <span className="text-muted-foreground">total</span>
        </div>
        {hasUnsavedChanges && (
          <Badge variant="secondary" className="bg-amber-500/10 text-amber-600 border-amber-500/20">
            Unsaved changes
          </Badge>
        )}
      </div>

      {/* Slide Health Banner */}
      <SlideHealthBanner rows={health?.rows ?? []} onScrollToFirst={handleScrollToFirstIssue} />

      {/* Filters */}
      <Card>
        <CardContent className="pt-4 pb-3">
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search slides..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[160px] h-9">
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
                  <SelectItem key={key} value={key}>{cfg.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex items-center gap-2 ml-auto">
              <Label htmlFor="show-disabled" className="text-xs text-muted-foreground cursor-pointer">
                Show disabled
              </Label>
              <Switch
                id="show-disabled"
                checked={showDisabled}
                onCheckedChange={setShowDisabled}
                className="scale-75"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Slide List */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Meeting Slides</CardTitle>
        </CardHeader>
        <CardContent>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragEnd={handleDragEnd}
          >
            <div className="space-y-4">
              {groupedSlides.map(({ section, slides: sectionSlides }) => (
                <SectionGroup
                  key={section}
                  section={section}
                  slides={sectionSlides}
                  onToggle={handleToggle}
                  onDelete={handleDelete}
                  onClone={handleClone}
                  onEditContent={setContentSlide}
                  isPending={isPending}
                  isCloning={cloneSlide.isPending}
                  healthBySlide={healthBySlide}
                  numbering={numbering}
                />
              ))}
              {groupedSlides.length === 0 && (
                <div className="text-center py-12 text-muted-foreground">
                  <LayoutGrid className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No slides match your filters</p>
                </div>
              )}
            </div>
          </DndContext>
        </CardContent>
      </Card>

      {/* Add Slide Dialog */}
      <AddSlideDialog
        open={addDialogOpen}
        onClose={() => setAddDialogOpen(false)}
        onAdd={handleAddSlide}
        sections={sections}
        isPending={createSlide.isPending}
        slides={slides}
      />

      {/* Slide Content Editor Panel */}
      <SlideContentPanel
        slide={contentSlide}
        chapterId={selectedChapterId ?? ""}
        open={!!contentSlide}
        onOpenChange={(open) => !open && setContentSlide(null)}
        onSaved={(update) =>
          setLocalSlides((prev) => applySlideUpdate(prev, update))
        }
      />
    </div>
  );
}
