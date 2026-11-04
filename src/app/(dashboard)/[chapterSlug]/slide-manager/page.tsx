"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useChapterContext } from "@/contexts/ChapterContext";
import {
  useSlideDefinitions,
  useUpdateSlide,
  useReorderSlides,
  useCreateSlide,
  useDeleteSlide,
  useRestoreSlides,
  useCloneSlide,
  type SlideDefinition,
  type SlideRange,
} from "@/hooks/useSlideDefinitions";
import { useSlideHealth } from "@/hooks/useSlideHealth";
import type { SlideHealthRow } from "@/lib/ppt/slide-health";
import { SlideHealthPill } from "./SlideHealthPill";
import { SlideHealthBanner } from "./SlideHealthBanner";
import { SlideContentPanel } from "./SlideContentPanel";
import { SlidePreviewPanel } from "./SlidePreviewPanel";
import { GenerateDeckPanel } from "@/components/ppt/GenerateDeckPanel";
import { SequencesPanel } from "./SequencesPanel";
import { applySlideUpdate } from "./applySlideUpdate";
import { isEditableContent } from "./isEditableContent";
import { resolveSlideForEdit, useSlideEditLink } from "./edit-link";
import { resolveSlideRangeDisplay } from "./resolveSlideRangeDisplay";
import { uploadFileWithProgress } from "./fields/upload";
import { collectOverflowRows } from "@/lib/slide-manager/collect-overflow-rows";
import { EditHistoryBadge } from "@/components/slide-manager/EditHistoryBadge";
import { countSlideChanges } from "@/lib/slide-manager/count-slide-changes";
import { groupSlidesBySection } from "@/lib/slide-manager/group-slides-by-section";
import { SLIDE_NOTE_MAX_LENGTH } from "@/lib/slide-manager/slide-note";
import { useSlideLayoutSave } from "@/hooks/useSlideLayoutSave";
import {
  buildHandleSectionBlockDragEnd,
  buildHandleMoveSlide,
} from "@/lib/slide-manager/section-block-handlers";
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
  DialogDescription,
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
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { useSlideSections } from "@/hooks/useSlideSections";
import { buildSlideManagerLayoutHref } from "@/app/layouts/lib/slide-manager-context";
import { NON_COPYABLE_SLIDE_KEYS } from '@/lib/ppt/copy-follows-original.mjs';
import {
  AddSectionDialog,
  RenameSectionDialog,
  DeleteSectionDialog,
} from "@/components/slide-manager/SectionDialogs";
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
  Archive,
  Eye,
  EyeOff,
  LayoutGrid,
  Database,
  Crown,
  Calculator,
  FileText,
  Users,
  Pencil,
  ExternalLink,
  FolderPlus,
  MoreVertical,
  Edit3,
  ArrowUp,
  ArrowDown,
  FolderOpen,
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
  onPreviewContent: (slide: SlideDefinition) => void;
  onMoveToSection: (slideId: string, targetSection: string) => void;
  onAddLayout: (slide: SlideDefinition) => void;
  onUpdateDescription?: (slideId: string, description: string | null) => Promise<void>;
  allSections: string[];
  orphanSections: string[];
  isPending: boolean;
  isCloning: boolean;
  structuralDisabled?: boolean;
  health?: SlideHealthRow;
  range?: SlideRange;
  numberingStale?: boolean;
  chapterId: string;
}

function SortableSlide({ slide, onToggle, onDelete, onClone, onEditContent, onPreviewContent, onMoveToSection, onAddLayout, onUpdateDescription, allSections, orphanSections, isPending, isCloning, structuralDisabled, health, range, numberingStale = false, chapterId }: SortableSlideProps) {
  const [descOpen, setDescOpen] = useState(false);
  const rawDescription = (slide.config as Record<string, unknown> | null)?.description;
  const description = typeof rawDescription === "string" ? rawDescription.trim() : undefined;
  const [descDraft, setDescDraft] = useState(description ?? "");
  const [isSavingDesc, setIsSavingDesc] = useState(false);

  useEffect(() => {
    if (!descOpen) setDescDraft(description ?? "");
  }, [description, descOpen]);

  const handleSaveDesc = async () => {
    if (!onUpdateDescription) return;
    setIsSavingDesc(true);
    try {
      await onUpdateDescription(slide.id, descDraft.trim() || null);
      setDescOpen(false);
    } catch {
      // The page already showed the error. Keep the popover open with the typed draft so the user can retry.
    } finally {
      setIsSavingDesc(false);
    }
  };

  const handleDeleteDesc = async () => {
    if (!onUpdateDescription) return;
    setIsSavingDesc(true);
    try {
      await onUpdateDescription(slide.id, null);
      setDescDraft("");
      setDescOpen(false);
    } catch {
      // Same as save: keep the popover and the draft.
    } finally {
      setIsSavingDesc(false);
    }
  };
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
  // R12 / Change A — gate also covers custom DESIGNATION rows so admins can
  // edit the display label of admin-added rows like "Dhurandhar of Kronos".
  const isEditable = !slide.copyOfSlideId && isEditableContent(slide);
  const hasContent = isEditable && Object.keys(slide.config ?? {}).length > 0;

  // R12 / Change B3 — single contextual chip per slide type. Health issues
  // override the type-specific chip so red flags always win the slot.
  const infoChip = (() => {
    if (slide.copyOfSlideId) return <span className="text-xs text-muted-foreground">Follows Original</span>;
    if (slide.isCustom && (slide.slideType === "STATIC" || slide.slideType === "DESIGNATION") && !linkedRole &&
      (!health || health.status === "OK" || health.status === "UNMAPPED")) {
      return <Link href="/assignments" className="text-[10px] text-muted-foreground underline underline-offset-2 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">No role linked</Link>;
    }
    if (health && health.status !== "OK") {
      return <SlideHealthPill status={health.status} issue={health.issue} />;
    }
    if (slide.isCustom && linkedRole) {
      return (
        <Link
          href={`/assignments?highlight=${linkedRole.id}`}
          aria-label={`Go to role ${linkedRole.name} in Assignments`}
          className="block min-w-0 max-w-full cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Badge
            variant="secondary"
            className="h-6 max-w-full gap-1 font-medium hover:bg-secondary/60 transition-colors duration-200 whitespace-nowrap"
          >
            <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate min-w-0">{linkedRole.name}</span>
            <span className="text-muted-foreground shrink-0">· {linkedRole.memberCount}</span>
          </Badge>
        </Link>
      );
    }
    switch (slide.slideType) {
      case "DATA_DRIVEN":
        return hasContent ? (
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
        );
      case "DESIGNATION":
        return linkedRole ? (
          <Link
            href={`/assignments?highlight=${linkedRole.id}`}
            aria-label={`Go to role ${linkedRole.name} in Assignments`}
            className="block min-w-0 max-w-full cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Badge
              variant="secondary"
              className="h-6 max-w-full gap-1 font-medium hover:bg-secondary/60 transition-colors duration-200 whitespace-nowrap"
            >
              <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate min-w-0">{linkedRole.name}</span>
              <span className="text-muted-foreground shrink-0">· {linkedRole.memberCount}</span>
            </Badge>
          </Link>
        ) : (
          <Link
            href="/assignments"
            className="cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span className="text-[10px] text-muted-foreground/50 underline underline-offset-2 hover:text-muted-foreground transition-colors duration-150">
              No role linked
            </span>
          </Link>
        );
      case "STATIC":
        return null;
      case "RULES_BASED":
        if (range && range.start > 0) {
          const total = range.end - range.start + 1;
          return (
            <Badge
              variant="outline"
              className="text-[10px] px-1.5 py-0 h-4 shrink-0 font-normal text-muted-foreground"
            >
              {total} {total === 1 ? "slide" : "slides"}
            </Badge>
          );
        }
        return (
          <Badge
            variant="outline"
            className="text-[10px] px-1.5 py-0 h-4 shrink-0 font-normal text-muted-foreground"
          >
            Per member
          </Badge>
        );
      default:
        return null;
    }
  })();

  return (
    <div
      ref={setNodeRef}
      id={`slide-${slide.slideKey}`}
      style={style}
      className={cn(
        "group flex items-center gap-3 px-3 py-2.5 rounded-lg border bg-card transition-all w-full",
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

      <div
        title={typeConfig.label}
        className={cn(
          "flex items-center justify-center w-7 h-7 rounded-md shrink-0",
          typeConfig.bg,
        )}
      >
        <TypeIcon className={cn("h-3.5 w-3.5", typeConfig.color)} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span
            className={cn(
              "text-sm font-medium truncate",
              !slide.isEnabled && "line-through text-muted-foreground"
            )}
            title={slide.label}
          >
            {slide.label}
          </span>
          {!description && onUpdateDescription && !slide.copyOfSlideId && (
            <Popover open={descOpen} onOpenChange={setDescOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDescOpen(true);
                  }}
                  className="opacity-0 group-hover:opacity-70 hover:!opacity-100 p-0.5 text-muted-foreground hover:text-foreground rounded transition-opacity"
                  title="Add note / description"
                  aria-label={`Add note for ${slide.label}`}
                >
                  <Pencil className="h-3 w-3" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-3" align="start" onPointerDown={(e) => e.stopPropagation()}>
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold">Slide Manager Note</h4>
                    <p className="text-[11px] text-muted-foreground">
                      Visible only in Slide Manager (e.g. &ldquo;VP&rdquo;, &ldquo;ST&rdquo;, or speaker note). Does not appear on the slide.
                    </p>
                  </div>
                  <Input
                    value={descDraft}
                    onChange={(e) => setDescDraft(e.target.value)}
                    placeholder="e.g. VP or ST"
                    className="h-8 text-xs"
                    autoFocus
                    maxLength={SLIDE_NOTE_MAX_LENGTH}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveDesc();
                    }}
                  />
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setDescOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={handleSaveDesc}
                      disabled={isSavingDesc || !descDraft.trim()}
                    >
                      {isSavingDesc ? "Saving..." : "Save"}
                    </Button>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          )}
          {slide.copyOfSlideId && (
            <span className="text-xs text-muted-foreground">
              Follows {slide.copyOf?.label ?? 'Original'}{' '}
              {slide.copyOf && <button type="button" className="text-primary underline underline-offset-2" onClick={(e) => { e.stopPropagation(); onEditContent(slide); }}>Edit original</button>}
            </span>
          )}
          {!!slide.copies?.length && <Badge variant="secondary" className="text-xs">Reused {slide.copies.length} Times</Badge>}
          {!slide.copyOfSlideId && slide.masterLayoutId && (
            <Badge
              variant="outline"
              className="text-[10px] px-1.5 py-0 h-4 shrink-0 font-medium border-primary/40 bg-primary/5 text-primary flex items-center gap-1 cursor-pointer hover:bg-primary/10"
              onClick={(e) => {
                e.stopPropagation();
                onAddLayout(slide);
              }}
              title="Click to view or change layout"
            >
              <LayoutGrid className="h-2.5 w-2.5" />
              Layout assigned
            </Badge>
          )}
          {Boolean((slide.config as Record<string, unknown> | null)?.showTimer) && (
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 shrink-0 font-medium bg-amber-500/10 text-amber-600 border-amber-500/20">
              ⏱️ Timer
            </Badge>
          )}
        </div>
        {description && (
          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
            <span
              className={cn(
                "text-xs text-muted-foreground truncate",
                !slide.isEnabled && "line-through text-muted-foreground/60"
              )}
              title={description}
            >
              {description}
            </span>
            {onUpdateDescription && !slide.copyOfSlideId && (
              <Popover open={descOpen} onOpenChange={setDescOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDescOpen(true);
                    }}
                    className="p-0.5 shrink-0 text-muted-foreground hover:text-foreground rounded transition-colors"
                    title="Edit description"
                    aria-label={`Edit note for ${slide.label}`}
                  >
                    <Pencil className="h-2.5 w-2.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-3" align="start" onPointerDown={(e) => e.stopPropagation()}>
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h4 className="text-xs font-semibold">Slide Manager Note</h4>
                      <p className="text-[11px] text-muted-foreground">
                        Visible only in Slide Manager (e.g. &ldquo;VP&rdquo;, &ldquo;ST&rdquo;, or speaker note). Does not appear on the slide.
                      </p>
                    </div>
                    <Input
                      value={descDraft}
                      onChange={(e) => setDescDraft(e.target.value)}
                      placeholder="e.g. VP or ST"
                      className="h-8 text-xs"
                      autoFocus
                      maxLength={SLIDE_NOTE_MAX_LENGTH}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveDesc();
                      }}
                    />
                    <div className="flex items-center justify-between pt-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={handleDeleteDesc}
                        disabled={isSavingDesc}
                      >
                        <Trash2 className="h-3 w-3 mr-1" />
                        Delete
                      </Button>
                      <div className="flex items-center gap-1.5 ml-auto">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setDescOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={handleSaveDesc}
                          disabled={isSavingDesc}
                        >
                          {isSavingDesc ? "Saving..." : "Save"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>
        )}
      </div>

      {/* InfoChip — auto-width chip slot, taking only required width */}
      <div className="hidden sm:flex items-center shrink-0 w-[110px] justify-start">
        {infoChip}
      </div>

      {/* Rendered slide position indicator */}
      {(() => {
        const display = resolveSlideRangeDisplay(range, slide.isEnabled, numberingStale);
        return (
          <span
            aria-hidden={display.isPlaceholder ? "true" : undefined}
            data-numbering-stale={display.isStale ? "true" : undefined}
            className={cn(
              "hidden md:inline-block shrink-0 text-[11px] tabular-nums text-right px-1 w-9",
              display.isPlaceholder ? "text-muted-foreground/50" : "text-muted-foreground",
              display.isStale && "text-amber-600 dark:text-amber-400 italic",
            )}
            title={display.tooltip}
          >
            {display.label}
          </span>
        );
      })()}

      {/* EditHistoryBadge — xl+ only; wide enough for date · name without overlapping Slide N */}
      <div className="hidden xl:flex items-center shrink-0 w-[11rem] min-w-[10rem] max-w-[12.5rem] justify-end overflow-hidden">
        <EditHistoryBadge
          updatedAt={slide.updatedAt}
          updatedBy={slide.updatedBy}
          className="min-w-0 max-w-full"
        />
      </div>

      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
        {/* Eye — preview: always rendered on every row type */}
        <Button
          variant="ghost"
          size="sm"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onPreviewContent(slide)}
          onMouseEnter={() => {
            if (slide.templateKey !== "video") {
              const img = new Image();
              img.src = `/api/ppt/preview-slide/${encodeURIComponent(slide.slideKey)}?chapterId=${encodeURIComponent(chapterId)}&page=1&t=${encodeURIComponent(slide.updatedAt ?? "")}`;
            }
          }}
          disabled={isPending}
          aria-label={`Preview ${slide.label}`}
          className={cn(
            "h-11 w-11 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground",
            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          )}
        >
          <Eye className="h-3.5 w-3.5" />
        </Button>
        {/* R12 / Change B4 (revised 2026-05-09) — explicit width-reserving
            <span> placeholders for non-rendered action slots, replacing the
            earlier `invisible pointer-events-none` button approach. The
            disabled-Button-with-visibility-hidden variant was being collapsed
            in flex layout in some scenarios, leaving toggles at different X
            positions across rows. Plain spans guarantee the slot reservation
            regardless of CSS engine quirks. Pencil + delete + clone all
            normalised to the same h-11 sm:h-7 responsive size so the cluster
            is column-aligned across every row type. */}
        {isEditable ? (
          <Button
            variant="ghost"
            size="sm"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onEditContent(slide)}
            disabled={isPending}
            aria-label={`Edit content for ${slide.label}`}
            className={cn(
              "h-11 w-11 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            )}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <span
            aria-hidden="true"
            className="h-11 w-11 sm:h-7 sm:w-7 shrink-0 inline-block"
          />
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
              className="h-11 w-11 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <FolderInput className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Move to section</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {allSections.filter((s) => s !== slide.section).map((s) => (
              <DropdownMenuItem
                key={s}
                onClick={() => onMoveToSection(slide.id, s)}
              >
                {s}
              </DropdownMenuItem>
            ))}
            {orphanSections.filter((s) => s !== slide.section && !allSections.includes(s)).length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs italic text-muted-foreground">
                  Other sections
                </DropdownMenuLabel>
                {orphanSections
                  .filter((s) => s !== slide.section && !allSections.includes(s))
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
            onAddLayout(slide);
          }}
          disabled={isPending || !!slide.copyOfSlideId}
          aria-label={`Add layout for ${slide.label}`}
          title={slide.copyOfSlideId ? 'Layout Follows Original' : slide.masterLayoutId ? "Change this slide's layout" : "Add Layout"}
          className={cn(
            "h-11 w-11 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            slide.masterLayoutId && "text-primary",
          )}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
        </Button>
        {!NON_COPYABLE_SLIDE_KEYS.has(slide.copyOf?.slideKey ?? slide.slideKey) && <Button
          variant="ghost"
          size="sm"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onClone(slide.id);
          }}
          disabled={isPending || isCloning || structuralDisabled}
          aria-label="Use This Slide Again"
          style={structuralDisabled ? { pointerEvents: "auto" } : undefined}
          title={structuralDisabled ? "Save or discard your layout changes first" : "Use This Slide Again"}
          className="h-11 w-11 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Copy className="h-3.5 w-3.5" />
        </Button>}
        <Switch
          checked={slide.isEnabled}
          onCheckedChange={(checked: boolean) => onToggle(slide.id, checked)}
          disabled={isPending}
          className="scale-75"
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            if (confirm(`Delete slide "${slide.label}"?`)) {
              onDelete(slide.id);
            }
          }}
          disabled={isPending || (structuralDisabled && !slide.isCustom)}
          aria-label={`Delete ${slide.label}`}
          style={structuralDisabled && !slide.isCustom ? { pointerEvents: "auto" } : undefined}
          title={structuralDisabled && !slide.isCustom ? "Save or discard your layout changes first" : "Delete slide"}
          className="h-11 w-11 sm:h-7 sm:w-7 p-0 text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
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
  onPreviewContent: (slide: SlideDefinition) => void;
  onMoveToSection: (slideId: string, targetSection: string) => void;
  onAddLayout: (slide: SlideDefinition) => void;
  onUpdateDescription?: (slideId: string, description: string | null) => Promise<void>;
  onRenameSection: (section: string) => void;
  onDeleteSection: (section: string, count: number) => void;
  onMoveSectionUp?: () => void;
  onMoveSectionDown?: () => void;
  allSections: string[];
  orphanSections: string[];
  isPending: boolean;
  isCloning: boolean;
  structuralDisabled?: boolean;
  healthBySlide: Map<string, SlideHealthRow>;
  numbering: Record<string, SlideRange>;
  numberingStale?: boolean;
  chapterId: string;
}

function SectionGroup({
  section,
  slides,
  isOrphan,
  onToggle,
  onDelete,
  onClone,
  onEditContent,
  onPreviewContent,
  onMoveToSection,
  onAddLayout,
  onUpdateDescription,
  onRenameSection,
  onDeleteSection,
  onMoveSectionUp,
  onMoveSectionDown,
  allSections,
  orphanSections,
  isPending,
  isCloning,
  structuralDisabled,
  healthBySlide,
  numbering,
  numberingStale = false,
  chapterId,
}: SectionGroupProps) {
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
      <div className="flex items-center gap-2 w-full px-2 py-1.5 rounded-md hover:bg-muted/40 transition-colors group/sec">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center gap-2 flex-1 text-left cursor-pointer"
        >
          {collapsed ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          <span className="text-sm font-semibold">{section}</span>
          {isOrphan && (
            <span
              className="text-xs italic text-muted-foreground"
              title="This section is not part of the standard PPT structure"
            >
              (custom)
            </span>
          )}
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 ml-2">
            {enabledCount}/{slides.length}
          </Badge>
        </button>

        {/* Section Actions: Rename, Reorder, Delete */}
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
                aria-label="Section Options"
                disabled={isPending || structuralDisabled}
                style={structuralDisabled ? { pointerEvents: "auto" } : undefined}
          title={structuralDisabled ? "Save or discard your layout changes first" : "Section Options"}
              >
                <MoreVertical className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => onRenameSection(section)}>
                <Edit3 className="mr-2 h-4 w-4" />
                <span>Rename Section</span>
              </DropdownMenuItem>
              {onMoveSectionUp && (
                <DropdownMenuItem onClick={onMoveSectionUp}>
                  <ArrowUp className="mr-2 h-4 w-4" />
                  <span>Move Up in Flow</span>
                </DropdownMenuItem>
              )}
              {onMoveSectionDown && (
                <DropdownMenuItem onClick={onMoveSectionDown}>
                  <ArrowDown className="mr-2 h-4 w-4" />
                  <span>Move Down in Flow</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => onDeleteSection(section, slides.length)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                <span>Delete Section</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {!collapsed && (
        <div
          ref={setNodeRef}
          className={cn(
            "space-y-1 pl-2 rounded-md border border-transparent bg-transparent motion-safe:transition-[background-color,border-color] motion-safe:duration-150 motion-safe:ease-out p-1 min-h-[2.5rem]",
            isDragActive && "border-dashed border-primary/40 bg-primary/5",
            isDragActive && isOver && "border-solid border-primary bg-primary/10"
          )}
        >
          {slides.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/20 py-4 px-3 text-center my-1">
              <FolderOpen className="h-5 w-5 text-muted-foreground/60 mb-1" />
              <p className="text-xs font-medium text-foreground">Empty Section</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Drag slides here or select "Move to section…" from any slide. Or delete this section if not needed.
              </p>
            </div>
          ) : (
            <SortableContext items={slides.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              {slides.map((slide) => {
                const baseRange = numbering[slide.slideKey];
                const overflowRows = collectOverflowRows(slide.slideKey, numbering);
                return (
                  <div key={slide.id} className="w-full">
                    <SortableSlide
                      slide={slide}
                      onToggle={onToggle}
                      structuralDisabled={structuralDisabled}
                      onDelete={onDelete}
                      onClone={onClone}
                      onEditContent={onEditContent}
                      onPreviewContent={onPreviewContent}
                      onMoveToSection={onMoveToSection}
                      onAddLayout={onAddLayout}
                      onUpdateDescription={onUpdateDescription}
                      allSections={allSections}
                      orphanSections={orphanSections}
                      isPending={isPending}
                      isCloning={isCloning}
                      health={healthBySlide.get(slide.slideKey)}
                      range={baseRange}
                      numberingStale={numberingStale}
                      chapterId={chapterId}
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
          )}
        </div>
      )}
    </div>
  );
}

// ── Add Slide Dialog ──
//
// R10 / M31: 2-step picker.
//
//   Step 1: a 5-card grid (a Blank+Text / b Blank+Image / c Designation /
//           d Video / e PowerPoint Embed). Click navigates to step 2.
//   Step 2: per-option configuration form with a universal optional title.
//
// Each option maps to (slideType, templateKey) per the M31 spec table:
//   a → STATIC   / blank
//   b → STATIC   / image_slide
//   c → DESIGNATION / single_person OR multi_person (radio)
//   d → STATIC   / video
//   e → STATIC   / external_pptx
//
// Insert position: new slides land at the END of the chosen section block
// (Round 9 invariant). The server's POST handler computes the
// section-end displayOrder when no explicit value is sent — the dialog
// therefore omits displayOrder entirely.

import {
  AddSlideOptionCard,
  type AddSlideOptionValue,
} from "@/components/slide-manager/AddSlideOptionCard";
import { AddSlideDialog } from "@/components/slide-manager/AddSlideDialog";

// ── Main Page ──

export default function SlideManagerPage() {
  const { selectedChapterId } = useChapterContext();
  const currentChapter = useRef(selectedChapterId);
  currentChapter.current = selectedChapterId;
  const { data: session } = useSession();
  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN";
  const queryClient = useQueryClient();
  const { data, isLoading, isError: definitionsRefreshFailed } = useSlideDefinitions(selectedChapterId, false, true);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const archivedQuery = useSlideDefinitions(selectedChapterId, false, true, true, recoveryOpen);
  const recoveryGroups = useMemo(() => {
    const groups = new Map<string, SlideDefinition[]>();
    for (const slide of archivedQuery.data?.data ?? []) {
      if (!slide.isArchived) continue;
      const key = slide.archiveBatchId ?? slide.id;
      groups.set(key, [...(groups.get(key) ?? []), slide]);
    }
    return [...groups.entries()];
  }, [archivedQuery.data]);
  const { data: health } = useSlideHealth(selectedChapterId);
  const updateSlide = useUpdateSlide(selectedChapterId);
  const reorderSlides = useReorderSlides(selectedChapterId);
  const layoutSave = useSlideLayoutSave(selectedChapterId);
  const createSlide = useCreateSlide(selectedChapterId);
  const deleteSlide = useDeleteSlide(selectedChapterId);
  const restoreSlides = useRestoreSlides(selectedChapterId);
  const [deletingWithCopiesSlide, setDeletingWithCopiesSlide] = useState<{ id: string; label: string; copies: Array<{ id: string; label: string }> } | null>(null);
  const cloneSlide = useCloneSlide(selectedChapterId);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const isPending = isSavingOrder || layoutSave.isPending || !layoutSave.ready || updateSlide.isPending || reorderSlides.isPending || deleteSlide.isPending || restoreSlides.isPending;
  const isSaving = isSavingOrder || layoutSave.isPending || updateSlide.isPending || reorderSlides.isPending;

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
  // Dialog instances and close callbacks belong to the chapter visit in
  // which they rendered, including when the user returns A -> B -> A.
  const sectionDialogScope = useMemo(() => ({ chapterId: selectedChapterId }), [selectedChapterId]);
  const currentSectionDialogScope = useRef(sectionDialogScope);
  currentSectionDialogScope.current = sectionDialogScope;
  const [showAddSection, setShowAddSection] = useState(false);
  const [renamingSection, setRenamingSection] = useState<string | null>(null);
  const [deletingSectionData, setDeletingSectionData] = useState<{ name: string; slidesCount: number } | null>(null);

  const {
    sections: configuredSections,
    addSection,
    isAddingSection,
    renameSection,
    isRenamingSection,
    reorderSections,
    deleteSection,
    isDeletingSection,
  } = useSlideSections(selectedChapterId, layoutSave);

  const allSections = useMemo(() => {
    if (layoutSave.layout) return layoutSave.layout.sections.map(section => section.name);
    if (configuredSections && configuredSections.length > 0) {
      return configuredSections;
    }
    return [...SLIDE_SECTIONS];
  }, [configuredSections, layoutSave.layout]);

  const [localSlides, setLocalSlides] = useState<SlideDefinition[] | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const dirtyLayout = useRef(false);
  dirtyLayout.current = hasUnsavedChanges;
  const withStructuralLayoutWrite = async <T,>(write: () => Promise<T>): Promise<T> => {
    if (dirtyLayout.current) throw new Error("Save or discard your layout changes first");
    const result = await layoutSave.withStructuralLayoutWrite(write);
    if (currentChapter.current === selectedChapterId) setLocalSlides(null);
    return result;
  };

  const withSectionLayoutWrite = async (write: () => Promise<{ isCurrent: () => boolean } | null>) => {
    if (dirtyLayout.current) throw new Error("Save or discard your layout changes first");
    // The hook holds pending through the paired refresh. Stale completions
    // cannot clear a draft belonging to a new chapter or editor generation.
    const completion = await write();
    if (completion?.isCurrent()) setLocalSlides(null);
  };

  const handleMoveSection = async (sectionName: string, direction: "up" | "down") => {
    if (isPending) return;
    const idx = allSections.indexOf(sectionName);
    if (idx === -1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= allSections.length) return;

    const next = [...allSections];
    const temp = next[idx];
    next[idx] = next[targetIdx];
    next[targetIdx] = temp;

    try {
      await withSectionLayoutWrite(() => reorderSections(next));
    } catch {
      // The section hook shows the error, including the stale-layout guidance.
      // Leave the on-screen draft and held revision intact on failure.
    }
  };

  const [contentSlide, setContentSlide] = useState<SlideDefinition | null>(null);
  useSlideEditLink(data?.data, selectedChapterId, contentSlide, setContentSlide);
  const [previewSlide, setPreviewSlide] = useState<SlideDefinition | null>(null);
  const [previewTotalPages, setPreviewTotalPages] = useState(1);
  const [layoutPickerSlide, setLayoutPickerSlide] = useState<SlideDefinition | null>(null);

  // Layouts for the per-slide "Add Layout" picker — only fetched once the
  // dialog is actually open, since most Slide Manager visits never touch it.
  // chapterId is explicit (not just session-resolved) so a SUPER_ADMIN
  // switching chapters here can't get shown — and assign — another
  // chapter's layouts (the PUT route doesn't validate cross-chapter, so
  // this has to be right at the fetch).
  const {
    data: layoutsData,
    isLoading: layoutsLoading,
    isError: layoutsErrored,
  } = useQuery({
    queryKey: ["master-layouts", selectedChapterId],
    queryFn: async () => {
      const url = selectedChapterId
        ? `/api/master-layout?chapterId=${encodeURIComponent(selectedChapterId)}`
        : `/api/master-layout`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load layouts");
      return res.json() as Promise<{ layouts: { id: string; name: string }[] }>;
    },
    enabled: layoutPickerSlide !== null,
  });

  // Use local state for drag-and-drop (save on explicit action)
  const serverSlides = useMemo(() => {
    if (!layoutSave.layout || !layoutSave.ready) return data?.data;
    // Membership and every editable layout field come from the same snapshot
    // as the held revision. Separate/background reads supply metadata only.
    // Retain the validated metadata for this snapshot if a later background
    // read is older or incomplete. Snapshot members must never disappear.
    const metadata = new Map([...(layoutSave.metadata ?? []), ...(data?.data ?? [])].map(slide => [slide.id, slide]));
    return layoutSave.layout.definitions.map(layout => ({ ...metadata.get(layout.id)!, ...layout }))
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [data?.data, layoutSave.layout, layoutSave.metadata, layoutSave.ready]);
  const slides = localSlides ?? serverSlides ?? [];
  const sections = layoutSave.layout?.sections.map(section => section.name) ?? data?.sections ?? [];
  const numbering = data?.numbering ?? {};
  // R12-architecture: numbering is captured from the last /generate-full
  // run (Chapter.lastDeckNumbering on the server). Surfaced here so the UI
  // can show "as of <time>" and a hint when the user has made changes
  // since — making it explicit that "Slide 295" reflects a real deck
  // position, not a guess.
  const numberingGeneratedAt = data?.numberingGeneratedAt ?? null;
  const numberingSlidesCount = data?.numberingSlidesCount ?? null;
  // K1.1: the order changed since the last generation, so the numbers are old.
  const numberingStale = data?.numberingStale === true;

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

  const hasActiveFilter = Boolean(search || typeFilter !== "all" || !showDisabled);
  const groupedSlides = useMemo(
    () =>
      groupSlidesBySection(filteredSlides, {
        configuredSections: allSections,
        includeEmptySections: !hasActiveFilter,
      }),
    [filteredSlides, allSections, hasActiveFilter],
  );

  // Orphan sections derived from CURRENT localSlides (not just filtered) so
  // the Move-to-section menu offers them even when filters hide rows.
  const orphanSections = useMemo(() => {
    const configured = new Set<string>(allSections);
    const seen = new Set<string>();
    for (const s of slides) {
      if (!configured.has(s.section)) seen.add(s.section);
    }
    return [...seen].sort();
  }, [slides, allSections]);

  // Stats
  const totalEnabled = slides.filter((s) => s.isEnabled).length;
  const totalSlides = slides.length;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // R9 / M29 — drag-end + move-to-section handlers come from the testable
  // builders in @/lib/slide-manager/section-block-handlers. Both builders
  // re-flatten into the chapter's section blocks and re-emit displayOrder so
  // the local preview stays section-clean. Wrapping in useMemo gives a
  // stable identity per render-cycle (deps tracked via getSlides closure).
  const sectionBlockDragEnd = useMemo(
    () =>
      buildHandleSectionBlockDragEnd<SlideDefinition>({
        getSlides: () => localSlides ?? serverSlides ?? null,
        configuredSections: allSections,
        setSlides: (next) => setLocalSlides(next),
        setHasUnsavedChanges: (dirty) => setHasUnsavedChanges(dirty),
        toastSuccess: (msg) => toast.success(msg),
      }),
    [localSlides, serverSlides, allSections],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || isPending) return;
      sectionBlockDragEnd({
        activeId: String(active.id),
        overId: String(over.id),
      });
    },
    [sectionBlockDragEnd, isPending],
  );

  const handleMoveSlide = useMemo(
    () =>
      buildHandleMoveSlide<SlideDefinition>({
        getSlides: () => isPending ? null : localSlides ?? serverSlides ?? null,
        configuredSections: allSections,
        setSlides: (next) => setLocalSlides(next),
        setHasUnsavedChanges: (dirty) => setHasUnsavedChanges(dirty),
        toastSuccess: (msg) => toast.success(msg),
      }),
    [localSlides, serverSlides, allSections, isPending],
  );

  const handleToggle = async (slideId: string, enabled: boolean) => {
    if (isPending) return;
    const before = localSlides ?? serverSlides ?? null;
    if (!before) return;
    setLocalSlides(before.map(slide => slide.id === slideId ? { ...slide, isEnabled: enabled } : slide));
    try {
      await layoutSave.toggle(slideId, enabled);
      if (currentChapter.current !== selectedChapterId) return;
      // Update only this confirmed flag. Never refetch/rebase a held drag draft.
      queryClient.setQueriesData<{ data: SlideDefinition[] }>({ queryKey: ["slide-definitions", selectedChapterId] }, cached => cached ? {
        ...cached, data: cached.data.map(slide => slide.id === slideId ? { ...slide, isEnabled: enabled } : slide),
      } : cached);
    } catch (error) {
      if (currentChapter.current === selectedChapterId) setLocalSlides(before);
      toast.error(error instanceof Error ? error.message : "Failed to toggle slide");
    }
  };

  const handleUpdateDescription = async (slideId: string, description: string | null) => {
    // Send only the note. The server merges it into the fresh, locked row and returns what it committed.
    const savingChapter = selectedChapterId;
    // Capture the chapter VISIT: sectionDialogScope is a new object per visit, so A -> B -> A is also detected.
    const savingScope = sectionDialogScope;
    const isCurrentVisit = () => currentSectionDialogScope.current === savingScope;
    try {
      const result = await updateSlide.mutateAsync({ slideId, description, deferInvalidation: true });
      const saved = (result as { data?: { config?: unknown; updatedAt?: string | null } } | undefined)?.data;
      const config = saved?.config;
      if (config !== null && typeof config === "object" && !Array.isArray(config)) {
        if (!isCurrentVisit()) return; // superseded visit: no cache update, no draft update, no toast
        // Merge ONLY config, updatedAt and a null updatedBy: the PUT row's updatedBy is a user id; the list shows a display name.
        const patch: Partial<SlideDefinition> = { config: config as Record<string, unknown> };
        if (saved?.updatedAt !== undefined) { patch.updatedAt = saved.updatedAt; patch.updatedBy = null; }
        queryClient.setQueriesData<{ data: SlideDefinition[] }>(
          { queryKey: ["slide-definitions", savingChapter] },
          (cached) => cached ? { ...cached, data: cached.data.map((s) => (s.id === slideId ? { ...s, ...patch } : s)) } : cached,
        );
        // Touch only an existing local draft, only this row. A note never seeds a layout draft.
        setLocalSlides((prev) => (isCurrentVisit() ? applySlideUpdate(prev, { id: slideId, ...patch }) : prev));
      }
      if (!isCurrentVisit()) return;
      toast.success(description ? "Note updated" : "Note removed");
    } catch (error) {
      if (isCurrentVisit()) toast.error(error instanceof Error ? error.message : "Failed to update note");
      throw error; // SortableSlide keeps the popover open with the typed draft
    }
  };

  const withArchiveWrite = async <T,>(write: () => Promise<T>): Promise<T> => {
    if (!dirtyLayout.current) return withStructuralLayoutWrite(write);
    // Keep only the live draft. Restored membership and new rows come from
    // the paired GET; an archive toast never owns a copy of draft fields.
    return layoutSave.withStructuralLayoutWrite(write, true, snapshot => {
      const metadata = queryClient.getQueryData<{ data: SlideDefinition[] }>(["slide-definitions", selectedChapterId, false, false]);
      const byId = new Map((metadata?.data ?? []).map(slide => [slide.id, slide]));
      const fresh = snapshot.definitions.map(layout => ({ ...byId.get(layout.id)!, ...layout })).sort((a, b) => a.displayOrder - b.displayOrder);
      setLocalSlides(current => {
        if (!current || !dirtyLayout.current) return null;
        const included = new Set(snapshot.definitions.map(slide => slide.id));
        const surviving = current.filter(slide => included.has(slide.id));
        const held = new Set(surviving.map(slide => slide.id));
        return [...surviving, ...fresh.filter(slide => !held.has(slide.id))];
      });
    });
  };

  const handleRestore = async (slideIds: string[]) => {
    await withArchiveWrite(() => restoreSlides.mutateAsync(slideIds));
  };

  const handleDelete = async (slideId: string) => {
    const targetSlide = (localSlides ?? serverSlides)?.find((s) => s.id === slideId);
    if (dirtyLayout.current && !targetSlide?.isCustom) return;
    if (targetSlide?.copies && targetSlide.copies.length > 0) {
      setDeletingWithCopiesSlide({
        id: slideId,
        label: targetSlide.label,
        copies: targetSlide.copies,
      });
      return;
    }

    try {
      const result = await withArchiveWrite(() => deleteSlide.mutateAsync(slideId));
      const deletedIds: string[] = result?.deletedSlideIds || [slideId];
      setLocalSlides(current => current?.filter(slide => !deletedIds.includes(slide.id)) ?? null);
      toast.success(`Deleted slide "${targetSlide?.label || 'Slide'}".`, {
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              await handleRestore(deletedIds);
              toast.success(`Restored slide "${targetSlide?.label || 'Slide'}".`);
            } catch {
              toast.error("Failed to restore slide.");
            }
          },
        },
        duration: 8000,
      });
    } catch (error: unknown) {
      const err = error as { code?: string; copies?: Array<{ id: string; label: string }>; message?: string };
      if (err?.code === "HAS_COPIES" && err?.copies) {
        setDeletingWithCopiesSlide({
          id: slideId,
          label: targetSlide?.label || "Slide",
          copies: err.copies,
        });
      } else {
        toast.error(err?.message || "This slide could not be deleted.");
      }
    }
  };

  const handleConfirmDeleteAllCopies = async () => {
    if (!deletingWithCopiesSlide) return;
    const { id: slideId, label, copies } = deletingWithCopiesSlide;
    try {
      const result = await withArchiveWrite(() => deleteSlide.mutateAsync({ slideId, deleteAllCopies: true }));
      const deletedIds: string[] = result?.deletedSlideIds || [slideId, ...copies.map((c) => c.id)];
      setLocalSlides(current => current?.filter(slide => !deletedIds.includes(slide.id)) ?? null);
      setDeletingWithCopiesSlide(null);
      toast.success(`Deleted "${label}" and ${copies.length} ${copies.length === 1 ? "copy" : "copies"}.`, {
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              await handleRestore(deletedIds);
              toast.success(`Restored "${label}" and its copies.`);
            } catch {
              toast.error("Failed to restore slides.");
            }
          },
        },
        duration: 8000,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete slide and copies.");
    }
  };

  const handleSave = useCallback(async () => {
    if (!localSlides || isPending || !layoutSave.ready || layoutSave.isStale) return;
    const savingChapter = selectedChapterId;
    setIsSavingOrder(true);

    try {
      await layoutSave.save(localSlides.map((s, index) => ({
        id: s.id, displayOrder: index + 1, isEnabled: s.isEnabled, section: s.section,
      })));
      if (currentChapter.current !== savingChapter) return;

      setHasUnsavedChanges(false);
      // The hook has paired a fresh revision with the authoritative cache.
      setLocalSlides(null);
      toast.success("Slide changes saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save slide changes");
    } finally {
      setIsSavingOrder(false);
    }
  }, [localSlides, layoutSave, isPending, selectedChapterId]);

  const handleReloadLayout = async () => {
    const reloadingChapter = selectedChapterId;
    try {
      await layoutSave.reload();
      if (currentChapter.current !== reloadingChapter) return;
      setLocalSlides(null);
      setHasUnsavedChanges(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reload slide layout");
    }
  };

  const handleDiscard = () => {
    setLocalSlides(null);
    setHasUnsavedChanges(false);
  };

  const handleAddSlide = async (slideData: {
    label: string;
    slideType: string;
    section: string;
    templateKey: string;
    config?: Record<string, unknown>;
    displayOrder?: number;
    pendingUpload?: {
      file: File;
      fieldKey: "image" | "video_path" | "pptx_path";
    } | null;
  }) => {
    const { pendingUpload, ...createPayload } = slideData;
    const created = (await withStructuralLayoutWrite(() => createSlide.mutateAsync(createPayload))) as {
      data?: { id?: string };
    };
    const newSlideId = created?.data?.id;

    // R12-followup: if step 2 staged a file, finish the upload using the
    // freshly-minted slideId and patch the slide's config so the deck
    // renders with the asset on the very next regen. Errors here surface
    // as a toast — the slide itself is created, the admin can retry the
    // upload via the pencil. Without this, image/video/pptx slides shipped
    // empty (the deck builder saw config.*_pending_filename, not the URL
    // its templates actually look up).
    if (pendingUpload && newSlideId && selectedChapterId) {
      try {
        const result = await uploadFileWithProgress({
          chapterId: selectedChapterId,
          slideId: newSlideId,
          fieldKey: pendingUpload.fieldKey,
          file: pendingUpload.file,
        });
        const nextConfig: Record<string, unknown> = {
          ...(slideData.config ?? {}),
          [pendingUpload.fieldKey]: result.fileUrl,
        };
        // Drop the *_pending_filename hint now that the upload landed —
        // its only purpose was UI feedback during the in-flight create.
        delete nextConfig.image_pending_filename;
        delete nextConfig.video_pending_filename;
        delete nextConfig.pptx_pending_filename;
        await updateSlide.mutateAsync({ slideId: newSlideId, config: nextConfig });
      } catch (err) {
        toast.error(
          err instanceof Error
            ? `Slide created but upload failed: ${err.message}. Retry from the pencil.`
            : "Slide created but upload failed. Retry from the pencil.",
        );
      }
    }

    // The structural helper already refreshed layout data and revision together.
  };

  const handleClone = async (slideId: string) => {
    try {
      await withStructuralLayoutWrite(() => cloneSlide.mutateAsync(slideId));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'This slide could not be used again.');
    }
  };

  const changeCount = useMemo(
    () => localSlides ? countSlideChanges(data?.data ?? [], localSlides) : 0,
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
        hasUnsavedChanges && "pb-24 sm:pb-0 sm:pt-20",
      )}
    >
      <UnsavedChangesBar
        hasChanges={hasUnsavedChanges}
        changeCount={changeCount}
        isSaving={isSaving}
        canSave={layoutSave.ready && !layoutSave.isStale}
        onSave={handleSave}
      />

      {layoutSave.error && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <p>{layoutSave.error}</p>
          <Button variant="outline" className="mt-2 min-h-11" disabled={isSaving} onClick={handleReloadLayout}>
            Reload
          </Button>
        </div>
      )}

      {definitionsRefreshFailed && updateSlide.isSuccess && !updateSlide.variables?.deferInvalidation && (
        <div role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Change saved, but refresh failed. Your change is kept. Reload to refresh the slide list.
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Slide Manager</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Enable/disable slides, reorder sections, and edit titles and content
            (visitors, announcements). Multi-member split rules are on Assignments;
            weekly presenter order comes from published Seating; chapter defaults
            are under Settings → PPT Defaults.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setRecoveryOpen(true)} disabled={isPending}>
            <Archive className="h-4 w-4 mr-1.5" />
            Deleted slides
          </Button>
          {hasUnsavedChanges && (
            <Button variant="ghost" size="sm" onClick={handleDiscard} disabled={isPending}>
              Discard
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={isPending || hasUnsavedChanges}
            style={hasUnsavedChanges ? { pointerEvents: "auto" } : undefined} title={hasUnsavedChanges ? "Save or discard your layout changes first" : undefined}
            onClick={() => setShowAddSection(true)}
            className="gap-1.5 cursor-pointer"
          >
            <FolderPlus className="h-4 w-4 text-red-600" />
            Add Section
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAddDialogOpen(true)} disabled={isPending || hasUnsavedChanges} style={hasUnsavedChanges ? { pointerEvents: "auto" } : undefined} title={hasUnsavedChanges ? "Save or discard your layout changes first" : undefined} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Add Slide
          </Button>
        </div>
      </div>

      {/* Generate Deck panel — R13 MR-A
          Top-of-page strip that drives /api/ppt/auto-generate. Lives above
          the R12 row IA (InfoChip + Actions) so the most-used flow on this
          page is the first thing the user sees. The legacy /ppt-builder
          page still loads (with a deprecation banner) but no longer hosts
          the active button. */}
      <GenerateDeckPanel showSampleDeck />
      <SequencesPanel
        chapterId={selectedChapterId}
        slides={slides.map((s) => ({ id: s.id, isEnabled: s.isEnabled }))}
      />

      {/* Stats Bar */}
      <div className="flex items-center gap-4 text-sm flex-wrap">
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
        {/* Deck-position freshness indicator. The "Slide N" badges below
            are sourced from the LAST regenerated deck — surfaced here so
            the user can tell whether they're looking at fresh numbers. */}
        {numberingGeneratedAt && numberingStale ? (
          <div
            className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 ml-auto"
            data-testid="numbering-stale-indicator"
            title={`Slide positions come from the deck generated at ${new Date(numberingGeneratedAt).toLocaleString()} (${numberingSlidesCount} slides). The order has changed since, so they are out of date.`}
          >
            <Database className="h-3 w-3" />
            <span>Out of date, generate to refresh</span>
          </div>
        ) : numberingGeneratedAt ? (
          <div
            className="flex items-center gap-1.5 text-xs text-muted-foreground ml-auto"
            title={`Slide positions reflect the deck generated at ${new Date(numberingGeneratedAt).toLocaleString()} (${numberingSlidesCount} slides). Regenerate to refresh after changes.`}
          >
            <Database className="h-3 w-3" />
            <span>
              Positions as of{" "}
              {new Date(numberingGeneratedAt).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
                hour12: true,
              })}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground ml-auto">
            <Database className="h-3 w-3" />
            <span>Generate a deck to populate slide positions.</span>
          </div>
        )}
      </div>

      {/* Slide Health Banner — super-admin diagnostic; chapter admins don't need this clutter */}
      {isSuperAdmin && (
        <SlideHealthBanner rows={health?.rows ?? []} onScrollToFirst={handleScrollToFirstIssue} />
      )}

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
              {groupedSlides.map(({ section, slides: sectionSlides, isOrphan }, sIdx) => (
                <SectionGroup
                  key={section}
                  section={section}
                  slides={sectionSlides}
                  isOrphan={isOrphan}
                  onToggle={handleToggle}
                  structuralDisabled={hasUnsavedChanges}
                  onDelete={handleDelete}
                  onClone={handleClone}
                  onEditContent={(slide) => {
                    const target = resolveSlideForEdit(slides, slide.slideKey);
                    if (target) setContentSlide(target);
                  }}
                  onPreviewContent={(slide) => {
                    const baseRange = numbering[slide.slideKey];
                    setPreviewTotalPages(baseRange ? Math.max(1, baseRange.end - baseRange.start + 1) : 1);
                    setPreviewSlide(slide);
                  }}
                  onMoveToSection={handleMoveSlide}
                  onAddLayout={setLayoutPickerSlide}
                  onUpdateDescription={handleUpdateDescription}
                  onRenameSection={(sec) => setRenamingSection(sec)}
                  onDeleteSection={(sec, count) => setDeletingSectionData({ name: sec, slidesCount: count })}
                  onMoveSectionUp={sIdx > 0 ? () => handleMoveSection(section, "up") : undefined}
                  onMoveSectionDown={sIdx < groupedSlides.length - 1 ? () => handleMoveSection(section, "down") : undefined}
                  allSections={allSections}
                  orphanSections={orphanSections}
                  isPending={isPending}
                  isCloning={cloneSlide.isPending}
                  healthBySlide={healthBySlide}
                  numbering={numbering}
                  numberingStale={numberingStale}
                  chapterId={selectedChapterId ?? ""}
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
        sections={allSections}
        isPending={isPending || hasUnsavedChanges || createSlide.isPending}
        slides={slides}
      />

      {/* Configurable Section Dialogs */}
      <AddSectionDialog
        key={`add-section-${selectedChapterId}`}
        open={showAddSection}
        onClose={() => { if (currentSectionDialogScope.current === sectionDialogScope) setShowAddSection(false); }}
        existingSections={allSections}
        onAdd={async (name, insertAfter) => {
          await withSectionLayoutWrite(() => addSection({ name, insertAfter }));
        }}
        isPending={isPending || hasUnsavedChanges || isAddingSection}
      />

      {renamingSection && (
        <RenameSectionDialog
          key={`rename-section-${selectedChapterId}`}
          open={Boolean(renamingSection)}
          onClose={() => { if (currentSectionDialogScope.current === sectionDialogScope) setRenamingSection(null); }}
          currentName={renamingSection}
          onRename={async (oldName, newName) => {
            await withSectionLayoutWrite(() => renameSection({ oldName, newName }));
          }}
          isPending={isPending || hasUnsavedChanges || isRenamingSection}
        />
      )}

      {deletingSectionData && (
        <DeleteSectionDialog
          key={`delete-section-${selectedChapterId}`}
          open={Boolean(deletingSectionData)}
          onClose={() => { if (currentSectionDialogScope.current === sectionDialogScope) setDeletingSectionData(null); }}
          sectionName={deletingSectionData.name}
          slidesCount={deletingSectionData.slidesCount}
          onDelete={async (name) => {
            await withSectionLayoutWrite(() => deleteSection(name));
          }}
          isPending={isPending || hasUnsavedChanges || isDeletingSection}
        />
      )}

      {/* Slide Content Editor Panel */}
      <SlideContentPanel
        slide={contentSlide}
        chapterId={selectedChapterId ?? ""}
        open={!!contentSlide}
        onOpenChange={(open) => !open && setContentSlide(null)}
        onSaved={(update) =>
          setLocalSlides((prev) => applySlideUpdate(prev ?? serverSlides ?? null, update))
        }
      />

      {/* Slide Preview Panel */}
      <SlidePreviewPanel
        slide={previewSlide}
        chapterId={selectedChapterId ?? ""}
        open={!!previewSlide}
        onOpenChange={(open) => !open && setPreviewSlide(null)}
        totalPages={previewTotalPages}
        onEditContent={(slide) => {
          setPreviewSlide(null);
          const target = resolveSlideForEdit(slides, slide.slideKey);
          if (target) setContentSlide(target);
        }}
      />

      {/* Per-slide layout picker — assigns a MasterLayout to this one slide
          directly, without going through the Layout Editor's bulk Target
          dropdown. Uses the same masterLayoutId field that dropdown writes,
          just via the single-slide PUT route instead of the bulk one. */}
      <Dialog
        open={layoutPickerSlide !== null}
        onOpenChange={(open) => !open && setLayoutPickerSlide(null)}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <div className="flex items-center justify-between pr-4">
              <div>
                <DialogTitle>
                  Choose a layout for &ldquo;{layoutPickerSlide?.label}&rdquo;
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Select a layout template defined in the Layouts section.
                </DialogDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-7 gap-1 border-primary/30 text-primary hover:bg-primary/10"
                onClick={() => window.open("/layouts", "_blank")}
                title="Open Layouts section in new tab"
              >
                Layouts Section <ExternalLink className="h-3 w-3" />
              </Button>
            </div>
          </DialogHeader>
          <div className="flex flex-col gap-3 max-h-[60vh] overflow-y-auto p-1">
            {layoutsLoading ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Loading saved layouts…</p>
            ) : layoutsErrored ? (
              <p className="text-sm text-destructive py-4 text-center">
                Couldn&apos;t load layouts. Check your connection and reopen this dialog to retry.
              </p>
            ) : !layoutsData?.layouts.length ? (
              <div className="text-center py-6">
                <p className="text-sm text-muted-foreground mb-3">
                  No saved layouts yet — define custom layouts in the Layouts section first.
                </p>
                <Button
                  size="sm"
                  onClick={() => window.open("/layouts", "_blank")}
                >
                  Open Layouts Section <ExternalLink className="h-3.5 w-3.5 ml-1.5" />
                </Button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider px-1">
                  <span>Saved Custom Layouts ({layoutsData.layouts.length})</span>
                  <span className="text-[11px] normal-case text-muted-foreground/80 font-normal">
                    Defined in /layouts
                  </span>
                </div>
                {layoutsData.layouts.map((layout) => {
                  const isCurrent = layoutPickerSlide?.masterLayoutId === layout.id;
                  return (
                    <div
                      key={layout.id}
                      className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                        isCurrent
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border hover:border-primary/50 bg-card"
                      }`}
                    >
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">{layout.name}</span>
                          {isCurrent && (
                            <span className="text-[10px] bg-primary text-primary-foreground font-bold px-2 py-0.5 rounded-full">
                              Active
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          Custom layout saved in Layout Editor
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            if (!layoutPickerSlide || !selectedChapterId) return;
                            window.open(
                              buildSlideManagerLayoutHref({
                                chapterId: selectedChapterId,
                                slideId: layoutPickerSlide.id,
                                slideKey: layoutPickerSlide.slideKey,
                                layoutId: layout.id,
                              }),
                              "_blank",
                              "noopener,noreferrer",
                            );
                          }}
                          title="Open and edit this layout in Layouts section"
                        >
                          Edit Layout <ExternalLink className="h-3 w-3 ml-1" />
                        </Button>
                        <Button
                          size="sm"
                          variant={isCurrent ? "secondary" : "default"}
                          disabled={updateSlide.isPending || isCurrent}
                          onClick={() => {
                            if (!layoutPickerSlide) return;
                            const slideId = layoutPickerSlide.id;
                            updateSlide.mutate(
                              { slideId, masterLayoutId: layout.id },
                              {
                                onSuccess: () => {
                                  setLocalSlides((prev) =>
                                    applySlideUpdate(prev ?? serverSlides ?? null, { id: slideId, masterLayoutId: layout.id }),
                                  );
                                  toast.success(`Assigned "${layout.name}" to ${layoutPickerSlide.label}`);
                                  setLayoutPickerSlide(null);
                                },
                                onError: () => toast.error(`Failed to assign "${layout.name}"`),
                              },
                            );
                          }}
                        >
                          {isCurrent ? "Currently Used" : "Use this Layout"}
                        </Button>
                      </div>
                    </div>
                  );
                })}

                {layoutPickerSlide?.masterLayoutId && (
                  <div className="pt-2 border-t mt-1">
                    <Button
                      variant="outline"
                      className="w-full justify-center text-muted-foreground text-xs"
                      disabled={updateSlide.isPending}
                      onClick={() => {
                        const slideId = layoutPickerSlide.id;
                        updateSlide.mutate(
                          { slideId, masterLayoutId: null },
                          {
                            onSuccess: () => {
                              setLocalSlides((prev) =>
                                applySlideUpdate(prev ?? serverSlides ?? null, { id: slideId, masterLayoutId: null }),
                              );
                              toast.success("Cleared layout override (using chapter default)");
                              setLayoutPickerSlide(null);
                            },
                            onError: () => toast.error("Failed to clear the layout override"),
                          },
                        );
                      }}
                    >
                      Clear override (use chapter default)
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={recoveryOpen} onOpenChange={setRecoveryOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deleted slides</DialogTitle>
            <DialogDescription>Restore a deletion with its copies for 30 days. Slides keep their saved order and settings.</DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto space-y-3">
            {archivedQuery.isLoading && <p role="status">Loading deleted slides...</p>}
            {archivedQuery.isError && <p role="alert">Could not load deleted slides. Close and reopen to retry.</p>}
            {!archivedQuery.isLoading && !archivedQuery.isError && recoveryGroups.length === 0 && <p>No deleted slides.</p>}
            {recoveryGroups.map(([batch, rows]) => {
              const original = rows.find(slide => !slide.copyOfSlideId) ?? rows[0];
              const expired = rows.some(slide => slide.archivedAt && Date.now() - new Date(slide.archivedAt).getTime() > 30 * 24 * 60 * 60 * 1000);
              return (
                <div key={batch} className="rounded-md border p-3 space-y-2">
                  <p className="text-sm font-medium">{rows.map(slide => slide.label).join(', ')}</p>
                  <p className="text-xs text-muted-foreground">{expired ? 'Recovery period expired. Slides remain archived.' : original.archivedAt ? `Recover by ${new Date(new Date(original.archivedAt).getTime() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString()}` : 'Earlier deletion: stored settings will be preserved.'}</p>
                  <Button size="sm" variant="outline" style={hasUnsavedChanges ? { pointerEvents: "auto" } : undefined} title={hasUnsavedChanges ? "Save or discard your layout changes first" : undefined} disabled={expired || isPending || hasUnsavedChanges} aria-label={`Restore ${original.label}${rows.length > 1 ? ' and its copies' : ''}`} onClick={async () => {
                    try {
                      await handleRestore(rows.map(slide => slide.id));
                      setRecoveryOpen(false);
                      toast.success(`Restored "${original.label}"${rows.length > 1 ? ' and its copies' : ''}.`);
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : 'Failed to restore slides.');
                    }
                  }}>Restore{rows.length > 1 ? ` ${rows.length} slides` : ''}</Button>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {deletingWithCopiesSlide && (
        <Dialog open={Boolean(deletingWithCopiesSlide)} onOpenChange={(open) => !open && setDeletingWithCopiesSlide(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                Delete this slide and its {deletingWithCopiesSlide.copies.length} {deletingWithCopiesSlide.copies.length === 1 ? "copy" : "copies"}?
              </DialogTitle>
              <DialogDescription>
                Deleting {deletingWithCopiesSlide.label} will also hide these copies from the Slide Manager and deck:
              </DialogDescription>
            </DialogHeader>
            <ul className="list-disc pl-5 my-2 space-y-1 text-sm text-muted-foreground max-h-40 overflow-y-auto">
              {deletingWithCopiesSlide.copies.map((c) => (
                <li key={c.id} className="font-medium text-foreground">
                  {c.label}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Recover this deletion from Deleted slides for 30 days, including after leaving this page.
            </p>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" onClick={() => setDeletingWithCopiesSlide(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmDeleteAllCopies}
                disabled={isPending || deleteSlide.isPending}
              >
                {deleteSlide.isPending ? "Deleting..." : "Delete Slide & All Copies"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
