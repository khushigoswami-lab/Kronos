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
import { computeDragEndUpdate } from "@/lib/slide-manager/compute-drag-end-update";
import { countSlideChanges } from "@/lib/slide-manager/count-slide-changes";
import { flattenIntoSectionBlocks } from "@/lib/slide-manager/section-flatten";
import { groupSlidesBySection } from "@/lib/slide-manager/group-slides-by-section";
import { SLIDE_SECTIONS } from "@/lib/ppt-slides";
import { UnsavedChangesBar } from "@/components/layout/UnsavedChangesBar";
import { toast } from "sonner";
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
  FolderInput,
  GripVertical,
  Loader2,
  Plus,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
  onMoveToSection: (slideId: string, targetSection: string) => void;
  orphanSections: string[];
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

function SortableSlide({ slide, onToggle, onDelete, onClone, onEditContent, onMoveToSection, orphanSections, isPending, isCloning, health, range }: SortableSlideProps) {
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
        {/*
          R9 / M29 — Move-to-section dropdown. Always rendered (not
          hover-revealed) so the action is discoverable; tap target is
          44pt-equivalent on mobile via the responsive height.
        */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onPointerDown={(e) => e.stopPropagation()}
              disabled={isPending}
              aria-label={`Move ${slide.label} to a different section`}
              title="Move to section…"
              className="h-11 w-11 sm:h-9 sm:w-9 p-0 cursor-pointer text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <FolderInput className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Move to section</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {SLIDE_SECTIONS.filter((s) => s !== slide.section).map((s) => (
              <DropdownMenuItem
                key={s}
                onClick={() => onMoveToSection(slide.id, s)}
              >
                {s}
              </DropdownMenuItem>
            ))}
            {orphanSections.filter((s) => s !== slide.section).length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs italic text-muted-foreground">
                  Orphan sections
                </DropdownMenuLabel>
                {orphanSections
                  .filter((s) => s !== slide.section)
                  .map((s) => (
                    <DropdownMenuItem
                      key={s}
                      onClick={() => onMoveToSection(slide.id, s)}
                      className="italic"
                    >
                      {s}
                    </DropdownMenuItem>
                  ))}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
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
  isOrphan: boolean;
  onToggle: (id: string, enabled: boolean) => void;
  onDelete: (id: string) => void;
  onClone: (id: string) => void;
  onEditContent: (slide: SlideDefinition) => void;
  onMoveToSection: (slideId: string, targetSection: string) => void;
  orphanSections: string[];
  isPending: boolean;
  isCloning: boolean;
  healthBySlide: Map<string, SlideHealthRow>;
  numbering: Record<string, SlideRange>;
}

function SectionGroup({ section, slides, isOrphan, onToggle, onDelete, onClone, onEditContent, onMoveToSection, orphanSections, isPending, isCloning, healthBySlide, numbering }: SectionGroupProps) {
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
        {isOrphan && (
          <span
            className="text-xs italic text-muted-foreground"
            title="This section is not part of the canonical PPT structure"
          >
            (orphan)
          </span>
        )}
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
                    onMoveToSection={onMoveToSection}
                    orphanSections={orphanSections}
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
//
// M22 (R6): the Add Slide dialog only creates STATIC custom slides. The
// 4-option Type picker (DATA_DRIVEN / DESIGNATION / RULES_BASED / STATIC)
// is gone — those slide types are managed in their dedicated editors and
// can't be created ad-hoc. The user picks Section, Insert After (anchor
// for displayOrder placement), and Template (default `"blank"` — a clean
// canvas they can fill in later).

import {
  buildAddSlideSubmitPayload,
  INSERT_AT_END,
} from "./buildAddSlideSubmitPayload";

// All template options the simplified Add Slide flow exposes.
//   blank          — clean canvas (default; see ppt-service templates_misc.py)
//   title_only     — centered title card
//   image_slide    — full-bleed image (logos, announcements)
//   text_content   — title + bullet list
//   big_value      — single large metric / number
//
// Order matches the brief: blank first (default), then the four content
// templates in roughly increasing complexity. Listing all five (rather than
// blank-only) honours the user's "Template you can choose as per need"
// guidance — freedom without re-introducing the 4-type Type picker.
const TEMPLATE_OPTIONS = [
  {
    value: "blank",
    label: "Blank",
    description: "Themed background only — start from a clean canvas",
  },
  {
    value: "title_only",
    label: "Title only",
    description: "Centered title card, no image",
  },
  {
    value: "image_slide",
    label: "Image slide",
    description: "Full-bleed image (logos, announcements, custom artwork)",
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
] as const;

type TemplateKey = (typeof TEMPLATE_OPTIONS)[number]["value"];

const DEFAULT_TEMPLATE_KEY: TemplateKey = "blank";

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

export function AddSlideDialog({ open, onClose, onAdd, sections, isPending, slides }: AddSlideDialogProps) {
  const [label, setLabel] = useState("");
  const [section, setSection] = useState(sections[0] || "");
  const [templateKey, setTemplateKey] = useState<TemplateKey>(DEFAULT_TEMPLATE_KEY);
  // Default to "End of deck" — the safest, no-surprises placement. Users who
  // care about position can pick a specific slide; everyone else gets a
  // predictable append.
  const [insertAfterId, setInsertAfterId] = useState<string>(INSERT_AT_END);

  // Re-derive defaults each time the dialog opens so stale mount-time values
  // (empty slides array, deleted section) don't persist across opens.
  useEffect(() => {
    if (!open) return;
    setSection(sections[0] || "");
    setTemplateKey(DEFAULT_TEMPLATE_KEY);
    setInsertAfterId(INSERT_AT_END);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAdd = () => {
    if (!label.trim()) return;
    const payload = buildAddSlideSubmitPayload(
      { label, section, templateKey, insertAfterId },
      slides
    );
    onAdd(payload);
    setLabel("");
    setTemplateKey(DEFAULT_TEMPLATE_KEY);
    setInsertAfterId(INSERT_AT_END);
    onClose();
  };

  // Slides in the chosen section, sorted by displayOrder, used to populate
  // the "Insert After" dropdown. Cross-section moves aren't part of this
  // dialog — the chosen Section is authoritative.
  const sectionSlides = slides
    .filter((s) => s.section === section)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a Slide</DialogTitle>
          <p className="text-sm text-muted-foreground pt-1">
            Creates a custom static slide. Pick a template to start from — you
            can edit the slide content after it&apos;s added.
          </p>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="add-slide-name">
              Slide name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="add-slide-name"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g., Special Announcement"
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="add-slide-section">Section</Label>
            <Select
              value={section}
              onValueChange={(v) => {
                setSection(v);
                // Reset the anchor when section changes — the previous
                // insert-after target may not exist in the new section.
                setInsertAfterId(INSERT_AT_END);
              }}
            >
              <SelectTrigger id="add-slide-section"><SelectValue /></SelectTrigger>
              <SelectContent>
                {sections.map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="insert-after-select">Insert after</Label>
            <Select value={insertAfterId} onValueChange={setInsertAfterId}>
              <SelectTrigger id="insert-after-select"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={INSERT_AT_END}>End of deck</SelectItem>
                {sectionSlides.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                    No slides in this section yet.
                  </div>
                ) : (
                  sectionSlides.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              The new slide will appear immediately after the selected item.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="add-slide-template">Template</Label>
            <Select
              value={templateKey}
              onValueChange={(v) => setTemplateKey(v as TemplateKey)}
            >
              <SelectTrigger id="add-slide-template"><SelectValue /></SelectTrigger>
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
                Upload an image in Slide Content after the slide is added.
              </p>
            )}
            {templateKey === "blank" && (
              <p className="text-xs text-muted-foreground">
                Renders just the theme background and chrome. Switch templates
                later in Slide Content if you change your mind.
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleAdd} disabled={!label.trim() || isPending}>
            {isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            Add slide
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

  // R9 / M29 — group by canonical SLIDE_SECTIONS order, hide empty
  // canonical sections, render orphan sections last with a subtle
  // "(orphan)" suffix. Pure logic lives in groupSlidesBySection so the
  // ordering is unit-tested without mounting this page.
  const groupedSlides = useMemo(
    () => groupSlidesBySection(filteredSlides),
    [filteredSlides],
  );

  // Orphan sections derived from CURRENT localSlides (not just filtered) so
  // the Move-to-section menu offers them even when filters hide rows.
  const orphanSections = useMemo(() => {
    const canonical = new Set<string>(SLIDE_SECTIONS);
    const seen = new Set<string>();
    for (const s of slides) {
      if (!canonical.has(s.section)) seen.add(s.section);
    }
    return [...seen].sort();
  }, [slides]);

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
    const sourceSection = localSlides.find((s) => s.id === String(active.id))?.section;
    const next = computeDragEndUpdate(
      localSlides,
      String(active.id),
      String(over.id),
    );
    if (!next) return;
    // R9 / M29 — re-flatten so the persisted local preview maintains
    // contiguous section blocks even when a drop crossed a section
    // boundary. displayOrder is then re-emitted 1..N over the flat result.
    const reflatten = flattenIntoSectionBlocks(next);
    const withNewOrder = reflatten.map((s, i) => ({ ...s, displayOrder: i + 1 }));
    setLocalSlides(withNewOrder);
    setHasUnsavedChanges(true);

    const dragged = withNewOrder.find((s) => s.id === String(active.id));
    if (dragged && sourceSection !== undefined && sourceSection !== dragged.section) {
      toast.success(`Moved to ${dragged.section}`);
    }
  };

  // R9 / M29 — Move-to-section dropdown handler. Bumps the moved slide
  // to the deck-wide max + 1 displayOrder so the section flattener
  // places it at the END of the target section's block.
  const handleMoveSlide = useCallback(
    (slideId: string, targetSection: string) => {
      setLocalSlides((current) => {
        if (!current) return current;
        const maxDisplayOrder = current.reduce(
          (m, s) => (s.displayOrder > m ? s.displayOrder : m),
          0,
        );
        const updated = current.map((s) =>
          s.id === slideId
            ? { ...s, section: targetSection, displayOrder: maxDisplayOrder + 1 }
            : s,
        );
        const reflatten = flattenIntoSectionBlocks(updated);
        return reflatten.map((s, i) => ({ ...s, displayOrder: i + 1 }));
      });
      setHasUnsavedChanges(true);
      toast.success(`Moved to ${targetSection}`);
    },
    [],
  );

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

  const handleSave = useCallback(async () => {
    if (!localSlides) return;

    try {
      // Update per-slide section/isEnabled BEFORE the bulk reorder. The
      // reorder mutation's onSuccess invalidates the slide query, so running
      // it last means the resulting refetch sees an authoritative server
      // state — no brief window where a stale section is rendered.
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
      await reorderSlides.mutateAsync(localSlides.map((s) => s.id));

      setHasUnsavedChanges(false);
      // Drop the local snapshot so the next render picks up the authoritative
      // server state from the invalidation refetch.
      setLocalSlides(null);
      toast.success("Slide changes saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save slide changes");
    }
  }, [localSlides, data, updateSlide, reorderSlides]);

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
  const isSaving = updateSlide.isPending || reorderSlides.isPending;

  const changeCount = useMemo(
    () => countSlideChanges(data?.data ?? [], localSlides ?? []),
    [data, localSlides],
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "space-y-6 max-w-4xl",
        // Reserve space for the sticky save bar so its fixed position doesn't
        // obscure page content while dirty. Mirrors /designations.
        hasUnsavedChanges && "pb-24 sm:pb-0 sm:pt-20",
      )}
    >
      <UnsavedChangesBar
        hasChanges={hasUnsavedChanges}
        changeCount={changeCount}
        isSaving={isSaving}
        canSave={true}
        onSave={handleSave}
      />

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Slide Manager</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your meeting presentation slides. Drag to reorder, toggle to enable/disable.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasUnsavedChanges && (
            <Button variant="ghost" size="sm" onClick={handleDiscard} disabled={isPending}>
              Discard
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setAddDialogOpen(true)} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Add Slide
          </Button>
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
              {groupedSlides.map(({ section, slides: sectionSlides, isOrphan }) => (
                <SectionGroup
                  key={section}
                  section={section}
                  slides={sectionSlides}
                  isOrphan={isOrphan}
                  onToggle={handleToggle}
                  onDelete={handleDelete}
                  onClone={handleClone}
                  onEditContent={setContentSlide}
                  onMoveToSection={handleMoveSlide}
                  orphanSections={orphanSections}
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
