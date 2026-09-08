"use client";

import { useState, useMemo, useCallback, useRef, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useDesignations, useSaveDesignations, type Designation } from "@/hooks/useDesignations";
import {
  useRoleDefinitions,
  useCreateRole,
  // R12-followup: SlideAdder consults the chapter's SlideDefinition list to
  // surface custom DESIGNATION slides alongside the static SLIDE_CATALOG.
  // Imported below from useSlideDefinitions; this comment marks the why so
  // future readers don't try to revert to catalog-only.
  useUpdateRole,
  useDeleteRole,
  useUpdateSlideMappings,
  useSeedMissingDefaultRoles,
  isConflictError,
  type RoleDefinition,
  type SlideDisplayMode,
} from "@/hooks/useRoleDefinitions";
import { useMembers } from "@/hooks/useMembers";
import { useSlideDefinitions } from "@/hooks/useSlideDefinitions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  ChevronDown,
  Crown,
  GripVertical,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Users,
  Users2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PPT_SLIDES, SLIDE_CATALOG, SLIDE_LABEL_MAP, SLIDE_SPEC_MAP } from "@/lib/ppt-slides";
import { useSlideHealth } from "@/hooks/useSlideHealth";
import { missingDefaultRoles } from "@/lib/role-defaults.mjs";
import { sortRolesForManage } from "@/lib/designations/sort-roles-for-manage";
import { summarizeAssignments } from "@/lib/designations/summarize-assignments";
import { findDuplicateAssignments } from "@/lib/designations/find-duplicate-assignments";
import { countAssignmentChanges } from "@/lib/designations/count-assignment-changes";
import { resolveHighlightTab } from "@/lib/designations/resolve-highlight-tab";
import { UnsavedChangesBar } from "@/components/layout/UnsavedChangesBar";
import { toast } from "sonner";
import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// --- Types ---

interface RoleAssignment {
  clientId: string;
  roleDefinitionId: string;
  memberId: string;
  memberName: string;
  title?: string | null;
}

// --- Constants ---

const FREQUENCY_GROUPS = [
  { key: "WEEKLY" as const, label: "Review Weekly", description: "These roles typically change each meeting", color: "text-amber-500", bgColor: "bg-amber-500" },
  { key: "MONTHLY" as const, label: "Review Monthly", description: "Check these at the start of each month", color: "text-blue-500", bgColor: "bg-blue-500" },
  { key: "TENURE" as const, label: "Tenure Roles", description: "Fixed for the current leadership term", color: "text-green-500", bgColor: "bg-green-500" },
];

// Name always shows; the subtitle is either the company line or the role title.
const DISPLAY_MODE_OPTIONS: { value: SlideDisplayMode; label: string }[] = [
  { value: "COMPANY_INFO", label: "Company Info" },
  { value: "ROLE_TITLE", label: "Role Title" },
  { value: "BLANK", label: "Blank" },
];

const MULTI_SLIDE_TEMPLATES = new Set(["multi_person", "champions_auto"]);

// --- Helpers ---

function needsReview(frequency: string, lastUpdated: string | null): boolean {
  if (!lastUpdated) return false;
  const days = (Date.now() - new Date(lastUpdated).getTime()) / (1000 * 60 * 60 * 24);
  if (frequency === "WEEKLY") return days > 7;
  if (frequency === "MONTHLY") return days > 30;
  return false;
}

// Template choices surfaced in the "Link a slide" picker. DESIGNATION slides
// are rendered with either a single-person layout or a multi-person layout;
// those are the only two meaningful options for role-slide mappings today.
const TEMPLATE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "single_person", label: "Single Person" },
  { value: "multi_person", label: "Multi Person" },
];

/**
 * Draft shape used while editing a role's slide mappings in the client.
 * `templateKey` may be null for mappings loaded from the server that were
 * created before per-mapping template override existed — the UI flags those
 * rows so the admin sets a value before saving.
 */
type SlideMappingDraft = { slideId: string; displayOrder: number; templateKey: string | null };

/** Safely extract the saved `templateKey` from a RoleDefinition.slideMappings entry. */
function readMappingTemplateKey(m: unknown): string | null {
  const key = (m as { templateKey?: string | null } | null | undefined)?.templateKey;
  return typeof key === "string" && key.length > 0 ? key : null;
}

function timeAgo(dateStr: string | null): string {
  if (!dateStr) return "never";
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

function newClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `asg_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
}

// --- Page Component ---

// Next.js 15 requires useSearchParams() to live inside a Suspense boundary,
// so the page is split into a thin export that provides the boundary and a
// client-only inner component that owns all the data + URL state. The
// fallback matches the existing "loading" affordance.
export default function DesignationsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <DesignationsPageInner />
    </Suspense>
  );
}

type FrequencyTabValue = "ALL" | "WEEKLY" | "MONTHLY" | "TENURE" | "MANAGE";

function DesignationsPageInner() {
  const searchParams = useSearchParams();
  const highlightRoleId = searchParams.get("highlight");
  const { selectedChapterId } = useChapterContext();
  // Always fetch inactive roles too — frequency groups filter to active only, Manage Roles shows all.
  const { data: rolesData, isLoading: loadingRoles } = useRoleDefinitions(selectedChapterId, { includeInactive: true });
  const { data: designationsData, isLoading: loadingDesignations } = useDesignations(selectedChapterId);
  const { data: membersData, isLoading: loadingMembers } = useMembers(selectedChapterId, { status: "ACTIVE", limit: 100 });
  const saveMutation = useSaveDesignations();
  const seedMissingRoles = useSeedMissingDefaultRoles(selectedChapterId);

  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  // Snapshot of the last-known-saved state. Used to compute the unsaved-change
  // count shown in the sticky save bar — i.e. "3 unsaved changes" (adds +
  // removes + retitles vs. this baseline). Seeded from the server on mount
  // and refreshed in handleSave after a successful write.
  const [baselineAssignments, setBaselineAssignments] = useState<RoleAssignment[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleDefinition | null>(null);
  const [creatingRole, setCreatingRole] = useState(false);
  const [deletingRole, setDeletingRole] = useState<RoleDefinition | null>(null);
  // Client-side id of the most recently added assignment — used to auto-focus
  // its sub-role title input (only for allowMultiple roles).
  const [justAddedClientId, setJustAddedClientId] = useState<string | null>(null);

  const roleDefinitions = useMemo(() => rolesData?.data ?? [], [rolesData]);
  const missingCatalogRoles = useMemo(
    () => missingDefaultRoles(roleDefinitions.map((role) => role.slug)),
    [roleDefinitions],
  );

  // R12 / Change F+G2 — when /designations is opened with `?highlight=<roleId>`,
  // auto-switch to the role's frequency tab, scroll its card into view, and
  // pulse a focus ring for ~2.5s. Tab switch happens FIRST so the card refs
  // exist when the scroll effect runs.
  const [activeTab, setActiveTab] = useState<FrequencyTabValue>("ALL");
  const [highlightedRoleId, setHighlightedRoleId] = useState<string | null>(null);
  const roleCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    const target = resolveHighlightTab(highlightRoleId, roleDefinitions);
    if (target) setActiveTab(target);
  }, [highlightRoleId, roleDefinitions]);

  useEffect(() => {
    if (!highlightRoleId || !initialized) return;
    const t = setTimeout(() => {
      const el = roleCardRefs.current.get(highlightRoleId);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedRoleId(highlightRoleId);
      const t2 = setTimeout(() => setHighlightedRoleId(null), 2500);
      return () => clearTimeout(t2);
    }, 350); // wait for tab switch + render
    return () => clearTimeout(t);
  }, [highlightRoleId, initialized, activeTab]);

  // Initialize local state from server data
  useEffect(() => {
    if (designationsData && !initialized) {
      const initial: RoleAssignment[] = designationsData.data.map((d: Designation) => ({
        clientId: newClientId(),
        roleDefinitionId: d.roleDefinitionId,
        memberId: d.memberId,
        memberName: `${d.member.firstName} ${d.member.lastName}`,
        title: d.title,
      }));
      setAssignments(initial);
      setBaselineAssignments(initial);
      setInitialized(true);
    }
  }, [designationsData, initialized]);

  const members = useMemo(() => {
    if (!membersData?.data) return [];
    return membersData.data
      .filter((m: { status: string }) => m.status === "ACTIVE")
      .map((m: { id: string; firstName: string; lastName: string; company: string }) => ({
        id: m.id,
        name: `${m.firstName} ${m.lastName}`,
        company: m.company,
      }))
      .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));
  }, [membersData]);

  const getAssignmentsForRole = useCallback((roleDefId: string) => {
    return assignments.filter((a) => a.roleDefinitionId === roleDefId);
  }, [assignments]);

  const addMemberToRole = useCallback((roleDefId: string, memberId: string) => {
    const member = members.find((m: { id: string }) => m.id === memberId);
    if (!member) return;

    const role = roleDefinitions.find((r) => r.id === roleDefId);

    // For non-allowMultiple roles, only one member is permitted at all.
    // For allowMultiple roles, the user adds members first and types titles after;
    // true duplicates (same memberId+title) are rejected at the DB level via the unique index.
    if (!role?.allowMultiple) {
      if (assignments.some((a) => a.roleDefinitionId === roleDefId)) return;
    }

    const newId = newClientId();
    setAssignments((prev) => [
      ...prev,
      {
        clientId: newId,
        roleDefinitionId: roleDefId,
        memberId,
        memberName: member.name,
        title: null,
      },
    ]);
    setHasChanges(true);
    // Remember this id so the freshly-rendered title input can auto-focus itself.
    // The consumer (SortableAssignmentRow) clears interest on mount; we also
    // clear defensively after the event loop so a stale id can't persist.
    setJustAddedClientId(newId);
    window.setTimeout(() => {
      setJustAddedClientId((prev) => (prev === newId ? null : prev));
    }, 300);
  }, [members, assignments, roleDefinitions]);

  const removeAssignment = useCallback((clientId: string) => {
    setAssignments((prev) => prev.filter((a) => a.clientId !== clientId));
    setHasChanges(true);
  }, []);

  const setAssignmentTitle = useCallback((clientId: string, title: string) => {
    setAssignments((prev) =>
      prev.map((a) => (a.clientId === clientId ? { ...a, title } : a))
    );
    setHasChanges(true);
  }, []);

  const reorderAssignmentsInRole = useCallback(
    (roleDefId: string, activeClientId: string, overClientId: string) => {
      setAssignments((prev) => {
        const inRole = prev.filter((a) => a.roleDefinitionId === roleDefId);
        const oldIndex = inRole.findIndex((a) => a.clientId === activeClientId);
        const newIndex = inRole.findIndex((a) => a.clientId === overClientId);
        if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return prev;
        const reordered = arrayMove(inRole, oldIndex, newIndex);
        // Preserve overall array shape: keep non-role items in place, and fill the
        // positions that held in-role items with the newly reordered in-role items.
        let cursor = 0;
        return prev.map((a) =>
          a.roleDefinitionId === roleDefId ? reordered[cursor++] : a,
        );
      });
      setHasChanges(true);
    },
    [],
  );

  // Flag assignments that would collide on the DB unique index
  // (same role + same member + same normalized sub-role title). We show these
  // rows with a red border and block Save so users aren't hit with a 500.
  const duplicateClientIds = useMemo(
    () => findDuplicateAssignments(assignments),
    [assignments],
  );
  const hasDuplicates = duplicateClientIds.size > 0;

  // Wrapped in useCallback so its identity is stable across renders. The
  // sticky save bar's keydown useEffect depends on `onSave`; without this
  // every keystroke in the form would tear down + reattach the global
  // listener (narrow race where Ctrl/Cmd+S could briefly be no-op).
  const handleSave = useCallback(async () => {
    if (!selectedChapterId) return;
    if (hasDuplicates) {
      toast.error("Some members are assigned twice with the same sub-role. Type a distinct sub-role for each highlighted row.");
      return;
    }
    try {
      await saveMutation.mutateAsync({
        chapterId: selectedChapterId,
        assignments: assignments.map((a) => ({
          roleDefinitionId: a.roleDefinitionId,
          memberId: a.memberId,
          isPrimary: false,
          title: a.title && a.title.trim().length > 0 ? a.title.trim() : null,
        })),
      });
      setHasChanges(false);
      // Refresh the baseline so the change-count reads zero until the user's
      // next edit. Without this the sticky bar's counter would persist even
      // though the DB is now in sync.
      setBaselineAssignments(assignments);
      toast.success("Assignments saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save assignments");
    }
  }, [selectedChapterId, hasDuplicates, saveMutation, assignments]);

  // Derived change count for the sticky save bar label. Runs over a small
  // list (tens of rows at most) so memoization is fine; uses the pure diff
  // helper in src/lib/designations/count-assignment-changes.mjs.
  const changeCount = useMemo(
    () => countAssignmentChanges(baselineAssignments, assignments),
    [baselineAssignments, assignments],
  );

  // R12 / Change G1 — counts surfaced as small badges next to each
  // frequency tab (active roles only). Manage tab shows everything via the
  // existing sortRolesForManage helper, so it doesn't need a count badge.
  const tabCounts = useMemo(() => {
    return {
      WEEKLY: roleDefinitions.filter((r) => r.isActive && r.frequency === "WEEKLY").length,
      MONTHLY: roleDefinitions.filter((r) => r.isActive && r.frequency === "MONTHLY").length,
      TENURE: roleDefinitions.filter((r) => r.isActive && r.frequency === "TENURE").length,
    };
  }, [roleDefinitions]);

  if (!selectedChapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to manage designations.</p>
      </div>
    );
  }

  if (loadingDesignations || loadingMembers || loadingRoles) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "space-y-6",
        // Reserve space for the sticky save bar so its fixed position doesn't
        // obscure the first row of content while dirty.
        // Mobile (<sm): bar is bottom-fixed ~72px, pad the bottom.
        // Tablet+ (sm:): bar is top-fixed 56px, pad the top.
        hasChanges && "pb-24 sm:pb-0 sm:pt-20",
      )}
    >
      {/* Sticky "Unsaved Changes" save bar — mounts nothing in the clean state
          so the normal page flow is unchanged, and slides in when there are
          unsaved edits. Keyboard Ctrl/Cmd+S + beforeunload guard live inside
          the component (only active while hasChanges=true). */}
      <UnsavedChangesBar
        hasChanges={hasChanges}
        changeCount={changeCount}
        isSaving={saveMutation.isPending}
        canSave={!hasDuplicates}
        disabledReason={hasDuplicates ? "Resolve duplicate sub-roles before saving" : undefined}
        onSave={handleSave}
      />

      {/* Header (Save button removed — lives in the sticky bar now) */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Crown className="h-6 w-6" />
            Assignments
          </h1>
          <p className="text-muted-foreground mt-1">
            Assign chapter roles and leadership positions. These feed into PPT slides automatically.
          </p>
        </div>
      </div>

      {/* Summary badges (unsaved-changes badge moved into the sticky bar) */}
      <div className="flex flex-wrap gap-2">
        {assignments.length > 0 && (
          <Badge variant="secondary" className="gap-1">
            <Users className="h-3 w-3" />
            {new Set(assignments.map((a) => a.memberId)).size} members assigned
          </Badge>
        )}
        {assignments.length > 0 && (
          <Badge variant="secondary" className="gap-1">
            {assignments.length} total assignments
          </Badge>
        )}
        {hasDuplicates && (
          <Badge variant="destructive" className="gap-1">
            <AlertCircle className="h-3 w-3" />
            {duplicateClientIds.size === 2
              ? "2 rows share a sub-role"
              : `${duplicateClientIds.size} rows share sub-roles`}
          </Badge>
        )}
      </div>

      {/* R12 / Change G1 — frequency groups now live inside a tabbed
          surface so the page is no longer a giant scroll. The "All" tab is
          identical to the previous stacked layout (preserved for users
          relying on muscle memory); the per-frequency tabs hide everything
          else; the "Manage" tab takes over from the bottom Collapsible. */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as FrequencyTabValue)}
      >
        <TabsList className="mb-4 flex flex-wrap h-auto gap-1">
          <TabsTrigger value="ALL">All</TabsTrigger>
          <TabsTrigger value="WEEKLY">
            Weekly
            {tabCounts.WEEKLY > 0 && (
              <Badge variant="secondary" className="ml-1.5 h-4 text-[10px] px-1.5 py-0">
                {tabCounts.WEEKLY}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="MONTHLY">
            Monthly
            {tabCounts.MONTHLY > 0 && (
              <Badge variant="secondary" className="ml-1.5 h-4 text-[10px] px-1.5 py-0">
                {tabCounts.MONTHLY}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="TENURE">
            Tenure
            {tabCounts.TENURE > 0 && (
              <Badge variant="secondary" className="ml-1.5 h-4 text-[10px] px-1.5 py-0">
                {tabCounts.TENURE}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="MANAGE">
            <Settings className="h-3.5 w-3.5 mr-1.5" />
            Manage
          </TabsTrigger>
        </TabsList>

        {/* ALL — preserves the previous stacked layout */}
        <TabsContent value="ALL" className="space-y-4">
          {FREQUENCY_GROUPS.map((group) => {
            const groupRoles = roleDefinitions.filter(
              (r) => r.frequency === group.key && r.isActive,
            );
            if (groupRoles.length === 0) return null;

            return (
              <Card key={group.key}>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <span className={cn("h-2.5 w-2.5 rounded-full", group.bgColor)} />
                    <CardTitle className="text-lg">{group.label}</CardTitle>
                  </div>
                  <p className="text-sm text-muted-foreground">{group.description}</p>
                </CardHeader>
                <CardContent className="space-y-4">
                  {groupRoles
                    .sort((a, b) => a.displayOrder - b.displayOrder)
                    .map((role) => (
                      <RoleSection
                        key={role.id}
                        role={role}
                        chapterId={selectedChapterId}
                        assignments={getAssignmentsForRole(role.id)}
                        members={members}
                        justAddedClientId={justAddedClientId}
                        duplicateClientIds={duplicateClientIds}
                        onAdd={addMemberToRole}
                        onRemove={removeAssignment}
                        onReorder={reorderAssignmentsInRole}
                        onTitleChange={setAssignmentTitle}
                        onRequestEdit={() => setEditingRole(role)}
                        onRequestDelete={() => setDeletingRole(role)}
                        cardRef={(el) => {
                          if (el) roleCardRefs.current.set(role.id, el);
                          else roleCardRefs.current.delete(role.id);
                        }}
                        highlightActive={highlightedRoleId === role.id}
                      />
                    ))}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        {/* Per-frequency tabs — flat list, no Card wrapper */}
        {(["WEEKLY", "MONTHLY", "TENURE"] as const).map((freq) => (
          <TabsContent key={freq} value={freq} className="space-y-4">
            {roleDefinitions
              .filter((r) => r.isActive && r.frequency === freq)
              .sort((a, b) => a.displayOrder - b.displayOrder)
              .map((role) => (
                <RoleSection
                  key={role.id}
                  role={role}
                  chapterId={selectedChapterId}
                  assignments={getAssignmentsForRole(role.id)}
                  members={members}
                  justAddedClientId={justAddedClientId}
                  duplicateClientIds={duplicateClientIds}
                  onAdd={addMemberToRole}
                  onRemove={removeAssignment}
                  onReorder={reorderAssignmentsInRole}
                  onTitleChange={setAssignmentTitle}
                  onRequestEdit={() => setEditingRole(role)}
                  onRequestDelete={() => setDeletingRole(role)}
                  cardRef={(el) => {
                    if (el) roleCardRefs.current.set(role.id, el);
                    else roleCardRefs.current.delete(role.id);
                  }}
                  highlightActive={highlightedRoleId === role.id}
                />
              ))}
            {roleDefinitions.filter((r) => r.isActive && r.frequency === freq).length === 0 && (
              <p className="text-sm text-muted-foreground italic py-6 text-center">
                No active {freq.toLowerCase()} roles. Create one from the Manage tab.
              </p>
            )}
          </TabsContent>
        ))}

        {/* MANAGE — content from the legacy Manage Roles Collapsible */}
        <TabsContent value="MANAGE" className="space-y-2">
          <div className="space-y-2">
            {sortRolesForManage(roleDefinitions).map((role) => (
              <div
                key={role.id}
                className={cn(
                  "flex items-center justify-between px-3 py-2.5 rounded-md border",
                  !role.isActive && "opacity-60",
                )}
              >
                <div className="flex items-center gap-3">
                  <span className="font-medium text-sm">{role.name}</span>
                  {role.allowMultiple && (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">Multi</Badge>
                  )}
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                    {role.frequency.toLowerCase()}
                  </Badge>
                  {!role.isActive && (
                    <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">Inactive</Badge>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {!role.isActive && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeletingRole(role)}
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                      aria-label={`Delete role ${role.name}`}
                      title="Delete permanently"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingRole(role)}
                    className="h-7 text-xs"
                  >
                    Edit
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCreatingRole(true)}
            className="gap-1"
          >
            <Plus className="h-3.5 w-3.5" />
            Add New Role
          </Button>
          {missingCatalogRoles.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              disabled={seedMissingRoles.isPending}
              onClick={async () => {
                try {
                  const result = await seedMissingRoles.mutateAsync();
                  const added = result?.data?.added ?? 0;
                  toast.success(
                    added === 0
                      ? "All catalog roles are already present"
                      : `Added ${added} missing catalog role${added === 1 ? "" : "s"}`,
                  );
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to add missing roles");
                }
              }}
            >
              {seedMissingRoles.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Add missing default roles
            </Button>
          )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Edit Role Dialog */}
      {editingRole && (
        <RoleEditDialog
          role={editingRole}
          chapterId={selectedChapterId}
          onClose={() => setEditingRole(null)}
          onRequestDelete={() => {
            const target = editingRole;
            setEditingRole(null);
            setDeletingRole(target);
          }}
        />
      )}

      {/* Create Role Dialog */}
      {creatingRole && (
        <RoleCreateDialog
          chapterId={selectedChapterId}
          onClose={() => setCreatingRole(false)}
        />
      )}

      {/* Delete Role Confirmation */}
      {deletingRole && (
        <DeleteRoleDialog
          role={deletingRole}
          chapterId={selectedChapterId}
          onClose={() => setDeletingRole(null)}
        />
      )}
    </div>
  );
}

// --- RoleSection Component ---

interface RoleSectionProps {
  role: RoleDefinition;
  chapterId: string;
  assignments: RoleAssignment[];
  members: { id: string; name: string; company: string }[];
  justAddedClientId: string | null;
  duplicateClientIds: Set<string>;
  onAdd: (roleDefId: string, memberId: string) => void;
  onRemove: (clientId: string) => void;
  onReorder: (roleDefId: string, activeClientId: string, overClientId: string) => void;
  onTitleChange: (clientId: string, title: string) => void;
  /** R12 — wired to setEditingRole at the page level. Replaces the inline
   *  edit affordance that used to live in the bottom Manage Roles list. */
  onRequestEdit: () => void;
  onRequestDelete: () => void;
  /** R12 / Change F — page-level Map<roleId, HTMLDivElement> ref so the
   *  scroll-into-view effect can find the right card. Receives null when
   *  the card unmounts. */
  cardRef?: (el: HTMLDivElement | null) => void;
  /** R12 / Change F — when true, the card paints a primary ring for ~2.5s
   *  to call attention to itself after a slide-manager deep link. */
  highlightActive?: boolean;
}

function RoleSection({ role, chapterId, assignments, members, justAddedClientId, duplicateClientIds, onAdd, onRemove, onReorder, onTitleChange, onRequestEdit, onRequestDelete, cardRef, highlightActive }: RoleSectionProps) {
  const [addingMember, setAddingMember] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // When user picks a member already assigned to this allowMultiple role, we
  // pause and ask them to confirm before creating a duplicate row.
  const [pendingDuplicate, setPendingDuplicate] = useState<{ memberId: string; memberName: string } | null>(null);
  const updateRole = useUpdateRole(chapterId);

  const handleMemberPicked = useCallback(
    (memberId: string) => {
      if (role.allowMultiple && assignments.some((a) => a.memberId === memberId)) {
        const member = members.find((m) => m.id === memberId);
        setPendingDuplicate({ memberId, memberName: member?.name ?? "This member" });
        setAddingMember(false);
        return;
      }
      onAdd(role.id, memberId);
      setAddingMember(false);
    },
    [role.allowMultiple, role.id, assignments, members, onAdd],
  );

  const confirmDuplicate = useCallback(() => {
    if (!pendingDuplicate) return;
    onAdd(role.id, pendingDuplicate.memberId);
    setPendingDuplicate(null);
  }, [pendingDuplicate, role.id, onAdd]);

  const cancelDuplicate = useCallback(() => setPendingDuplicate(null), []);

  // Available members: if role allows multiple, include everyone (same member can appear twice with different titles)
  const availableMembers = useMemo(() => {
    if (role.allowMultiple) return members;
    const assignedIds = new Set(assignments.map((a) => a.memberId));
    return members.filter((m) => !assignedIds.has(m.id));
  }, [role.allowMultiple, assignments, members]);

  const canAdd = role.isActive && (role.allowMultiple || assignments.length === 0);
  const review = needsReview(role.frequency, role.lastUpdated);
  const COMPACT_THRESHOLD = 3;
  const isCompact = assignments.length >= COMPACT_THRESHOLD && !expanded;
  const summary = useMemo(() => summarizeAssignments(assignments), [assignments]);
  const duplicateInRoleCount = useMemo(
    () => assignments.reduce((n, a) => (duplicateClientIds.has(a.clientId) ? n + 1 : n), 0),
    [assignments, duplicateClientIds],
  );
  const roleHasDuplicates = duplicateInRoleCount > 0;

  const showDisplayMode = role.slideMappings.length > 0;
  const hasMultiSlide = role.slideMappings.some((m) => {
    const fromMapping = m.templateKey;
    const fromCatalog = SLIDE_SPEC_MAP.get(m.slideId)?.templateKey ?? "";
    return MULTI_SLIDE_TEMPLATES.has(fromMapping || fromCatalog);
  });
  const showMaxPerSlide = role.allowMultiple && hasMultiSlide;
  const isChampionsRole = role.slideMappings.some(
    (m) => (m.templateKey || SLIDE_SPEC_MAP.get(m.slideId)?.templateKey) === "champions_auto"
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onReorder(role.id, String(active.id), String(over.id));
  };

  const handleDisplayModeChange = async (value: SlideDisplayMode) => {
    try {
      await updateRole.mutateAsync({ roleId: role.id, displayMode: value });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update display mode");
    }
  };

  const handleReactivate = async () => {
    try {
      await updateRole.mutateAsync({ roleId: role.id, isActive: true });
      toast.success(`${role.name} reactivated`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reactivate role");
    }
  };

  return (
    <div
      ref={cardRef}
      className={cn(
        "border rounded-lg p-4 motion-safe:transition-all motion-safe:duration-300",
        !role.isActive && "opacity-60",
        roleHasDuplicates && "border-destructive/60 bg-destructive/5",
        // R12 / Change F — primary-ring pulse triggered by ?highlight= deep
        // links from /slide-manager. Stays visible ~2.5s, then fades out.
        highlightActive && "ring-2 ring-primary ring-offset-2 bg-primary/5",
      )}
    >
      {/* R12 / Change G3 — header is a clean 5-element row:
          name + duplicate/inactive/member badges + spacer + gear + Add.
          DisplayMode selector, MaxPerSlide control, slide-mapping list,
          lastUpdated, Edit/Delete and the "Needs review" indicator all
          moved into the gear Popover so the always-visible row is short. */}
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <h3 className="font-medium text-sm text-foreground">{role.name}</h3>
        {!role.isActive && (
          <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">Inactive</Badge>
        )}
        {roleHasDuplicates && (
          <Badge
            variant="destructive"
            className="text-[10px] px-1.5 py-0 h-4 gap-1"
            title="Two or more rows share a member + sub-role combination. Give each a distinct sub-role to save."
          >
            <AlertCircle className="h-2.5 w-2.5" />
            {duplicateInRoleCount} {duplicateInRoleCount === 1 ? "row needs" : "rows need"} a distinct sub-role
          </Badge>
        )}
        {!roleHasDuplicates && summary.total > 0 && !summary.hasDuplicates && (
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
            {summary.total} {summary.total === 1 ? "member" : "members"}
          </Badge>
        )}
        {!roleHasDuplicates && summary.hasDuplicates && (
          <Badge
            variant="outline"
            title="Some members are assigned more than once with different sub-roles."
            className="text-[10px] px-1.5 py-0 h-4 gap-1 border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
          >
            <Users2 className="h-2.5 w-2.5" />
            {summary.total} assignments · {summary.uniqueMembers} {summary.uniqueMembers === 1 ? "member" : "members"}
          </Badge>
        )}

        <div className="flex-1" />

        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
              aria-label={`Settings for ${role.name}`}
              title="Role settings"
            >
              <Settings className="h-3.5 w-3.5" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 space-y-4" align="end">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Role Settings
            </p>

            {showDisplayMode && (
              <div className="space-y-1">
                <Label className="text-xs">Subtitle display mode</Label>
                <Select
                  value={role.displayMode}
                  onValueChange={(v) => handleDisplayModeChange(v as SlideDisplayMode)}
                  disabled={updateRole.isPending}
                >
                  <SelectTrigger className="h-8 text-xs" aria-label="Slide display mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DISPLAY_MODE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value} className="text-xs">
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {showMaxPerSlide && (
              <div className="space-y-1">
                <Label className="text-xs">Max members per slide</Label>
                <MaxPerSlideInline role={role} chapterId={chapterId} />
              </div>
            )}

            {showMaxPerSlide && (
              <div className="space-y-1">
                <Label className="text-xs">Max slides</Label>
                <MaxSlidePagesInline
                  role={role}
                  chapterId={chapterId}
                  isChampionsRole={isChampionsRole}
                />
              </div>
            )}

            {role.slideMappings.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">
                  Linked to {role.slideMappings.length} slide
                  {role.slideMappings.length === 1 ? "" : "s"}
                </p>
                <div className="max-h-[120px] overflow-y-auto space-y-0.5">
                  {role.slideMappings.map((m) => (
                    <p
                      key={m.slideId}
                      className="text-xs text-muted-foreground pl-2 truncate"
                      title={m.slideId}
                    >
                      · {SLIDE_LABEL_MAP.get(m.slideId) ?? m.slideId}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              Last updated: {timeAgo(role.lastUpdated)}
              {review && (
                <span className="ml-1 text-amber-600 dark:text-amber-500">⚠ Needs review</span>
              )}
            </p>

            <div className="flex gap-2 pt-1 border-t">
              {!role.isActive ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={handleReactivate}
                  disabled={updateRole.isPending}
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1" />
                  Reactivate
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={onRequestEdit}
                  disabled={updateRole.isPending}
                >
                  Edit role
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={onRequestDelete}
                aria-label={`Delete ${role.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        {role.isActive && canAdd && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setAddingMember(true)}
            className="gap-1 text-xs h-7"
          >
            <Plus className="h-3 w-3" />
            Add
          </Button>
        )}
      </div>

      {assignments.length === 0 && !addingMember && (
        <p className="text-xs text-muted-foreground italic">No one assigned</p>
      )}

      {/* Compact chip view for 3+ members */}
      {isCompact && (
        <button
          onClick={() => setExpanded(true)}
          className="flex items-center gap-1.5 flex-wrap cursor-pointer w-full text-left"
        >
          {assignments.slice(0, 2).map((a) => (
            <span
              key={a.clientId}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-muted/70 border"
            >
              {a.memberName}
              {a.title && <span className="text-muted-foreground">· {a.title}</span>}
            </span>
          ))}
          <span className="text-xs text-primary hover:underline">
            +{assignments.length - 2} more
          </span>
        </button>
      )}

      {/* Expanded member list with drag-to-reorder */}
      {!isCompact && assignments.length > 0 && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={assignments.map((a) => a.clientId)} strategy={verticalListSortingStrategy}>
            <div className="space-y-1.5">
              {assignments.map((a) => (
                <SortableAssignmentRow
                  key={a.clientId}
                  assignment={a}
                  role={role}
                  autoFocusTitle={justAddedClientId === a.clientId}
                  isDuplicate={duplicateClientIds.has(a.clientId)}
                  onRemove={onRemove}
                  onTitleChange={onTitleChange}
                />
              ))}

              {assignments.length >= COMPACT_THRESHOLD && (
                <button
                  onClick={() => setExpanded(false)}
                  className="text-xs text-muted-foreground hover:text-foreground cursor-pointer px-1"
                >
                  Collapse
                </button>
              )}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {addingMember && !pendingDuplicate && (
        <div className="mt-2">
          <MemberSearchSelect
            members={availableMembers}
            onSelect={handleMemberPicked}
            onCancel={() => setAddingMember(false)}
          />
        </div>
      )}

      {pendingDuplicate && (
        <div
          role="alertdialog"
          aria-label="Confirm duplicate assignment"
          className="mt-2 rounded-md border border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2.5 text-sm"
        >
          <p className="text-foreground mb-2">
            <span className="font-medium">{pendingDuplicate.memberName}</span> is already assigned to this role. Add them again with a different sub-role?
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={confirmDuplicate} className="h-7 text-xs">
              Add again
            </Button>
            <Button variant="outline" size="sm" onClick={cancelDuplicate} className="h-7 text-xs">
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// --- SortableAssignmentRow ---

interface SortableAssignmentRowProps {
  assignment: RoleAssignment;
  role: RoleDefinition;
  autoFocusTitle: boolean;
  isDuplicate: boolean;
  onRemove: (clientId: string) => void;
  onTitleChange: (clientId: string, title: string) => void;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}

function SortableAssignmentRow({ assignment, role, autoFocusTitle, isDuplicate, onRemove, onTitleChange }: SortableAssignmentRowProps) {
  const reducedMotion = useReducedMotion();
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: assignment.clientId,
    transition: reducedMotion ? null : undefined,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  useEffect(() => {
    if (autoFocusTitle) {
      titleInputRef.current?.focus();
    }
    // Run only when the autoFocus signal flips; assignment.clientId is stable.
  }, [autoFocusTitle]);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-center justify-between pl-1 pr-3 py-1.5 rounded-md text-sm",
        "bg-muted/50 border border-transparent",
        isDragging && "shadow-lg scale-[1.01] z-10 relative",
        isDuplicate && "border-destructive/60 bg-destructive/5",
      )}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          aria-label="Drag to reorder"
          {...attributes}
          {...listeners}
          className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 cursor-grab active:cursor-grabbing touch-none"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
        <span className="font-medium text-sm truncate">{assignment.memberName}</span>
        {(role.allowMultiple || role.displayMode === "ROLE_TITLE") && (
          <Input
            ref={titleInputRef}
            value={assignment.title ?? ""}
            onChange={(e) => onTitleChange(assignment.clientId, e.target.value)}
            placeholder={
              isDuplicate
                ? "Type a distinct sub-role"
                : role.allowMultiple
                ? "Sub-role (optional)"
                : "Custom subtitle (optional, defaults to role name)"
            }
            className={cn(
              "h-7 text-xs max-w-[180px] ml-1",
              isDuplicate && "border-destructive focus-visible:ring-destructive",
            )}
            aria-label={`Sub-role title for ${assignment.memberName}`}
            aria-invalid={isDuplicate || undefined}
          />
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onRemove(assignment.clientId)}
          className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
          aria-label={`Remove ${assignment.memberName}`}
        >
          <X className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

// --- Max Per Slide controls ---
//
// R12 / Change G3 — the popover-trigger version is no longer used (controls
// moved into the role settings gear popover). The inline version is what
// the gear popover renders directly.

interface MaxPerSlideInlineProps {
  role: RoleDefinition;
  chapterId: string;
}

function MaxPerSlideInline({ role, chapterId }: MaxPerSlideInlineProps) {
  const [value, setValue] = useState<number>(role.maxPerSlide);
  const updateRole = useUpdateRole(chapterId);

  useEffect(() => {
    setValue(role.maxPerSlide);
  }, [role.maxPerSlide]);

  const commit = async (next: number) => {
    const clamped = Math.min(50, Math.max(1, Math.floor(next)));
    if (clamped === role.maxPerSlide) return;
    try {
      await updateRole.mutateAsync({ roleId: role.id, maxPerSlide: clamped });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update max per slide");
    }
  };

  return (
    <div className="space-y-1">
      <Input
        id={`max-per-slide-inline-${role.id}`}
        type="number"
        min={1}
        max={50}
        value={value}
        onChange={(e) => setValue(Number(e.target.value))}
        onBlur={() => commit(value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit(value);
          }
        }}
        disabled={updateRole.isPending}
        className="h-8 text-sm"
      />
      <p className="text-[10px] text-muted-foreground leading-relaxed">
        Members over this limit split evenly across additional slides.
      </p>
    </div>
  );
}

interface MaxSlidePagesInlineProps {
  role: RoleDefinition;
  chapterId: string;
  isChampionsRole: boolean;
}

function MaxSlidePagesInline({ role, chapterId, isChampionsRole }: MaxSlidePagesInlineProps) {
  const [draft, setDraft] = useState<string>(
    role.maxSlidePages != null ? String(role.maxSlidePages) : ""
  );
  const updateRole = useUpdateRole(chapterId);

  useEffect(() => {
    setDraft(role.maxSlidePages != null ? String(role.maxSlidePages) : "");
  }, [role.maxSlidePages]);

  const commit = async () => {
    const trimmed = draft.trim();
    const next: number | null =
      trimmed === ""
        ? null
        : Math.min(20, Math.max(1, Math.floor(Number(trimmed)) || 1));
    if (next === role.maxSlidePages) return;
    try {
      await updateRole.mutateAsync({ roleId: role.id, maxSlidePages: next });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update max slides");
      setDraft(role.maxSlidePages != null ? String(role.maxSlidePages) : "");
    }
  };

  return (
    <div className="space-y-1">
      <Input
        id={`max-slide-pages-inline-${role.id}`}
        type="number"
        min={1}
        max={20}
        placeholder={isChampionsRole ? "Default: 2" : "No cap"}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        disabled={updateRole.isPending}
        className="h-8 text-sm"
      />
      <p className="text-[10px] text-muted-foreground leading-relaxed">
        Hard cap on overflow pages. Empty uses chapter PPT default
        {isChampionsRole ? " (Champions)" : ""} or template default
        {isChampionsRole ? " (2)" : " (no cap)"}.
      </p>
    </div>
  );
}

// --- Delete Role Dialog ---

interface DeleteRoleDialogProps {
  role: RoleDefinition;
  chapterId: string;
  onClose: () => void;
}

function DeleteRoleDialog({ role, chapterId, onClose }: DeleteRoleDialogProps) {
  const deleteRole = useDeleteRole(chapterId);

  const handleConfirm = async () => {
    try {
      await deleteRole.mutateAsync(role.id);
      toast.success(`${role.name} deleted`);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to delete role";
      toast.error(message);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete role?</DialogTitle>
          <DialogDescription>
            This permanently removes <span className="font-medium text-foreground">{role.name}</span> and its slide mappings. This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={deleteRole.isPending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={deleteRole.isPending} className="gap-1">
            {deleteRole.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- MemberSearchSelect Component ---

interface MemberSearchSelectProps {
  members: { id: string; name: string; company: string }[];
  onSelect: (memberId: string) => void;
  onCancel: () => void;
}

function MemberSearchSelect({ members, onSelect, onCancel }: MemberSearchSelectProps) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return members;
    const q = search.toLowerCase();
    return members.filter(
      (m) => m.name.toLowerCase().includes(q) || m.company.toLowerCase().includes(q)
    );
  }, [members, search]);

  return (
    <div className="flex items-center gap-2">
      <Popover open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 w-full justify-between text-sm font-normal">
            <span className="text-muted-foreground">Search members...</span>
            <ChevronDown className="h-3 w-3 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[320px] p-0" align="start">
          <div className="flex items-center border-b px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground mr-2 shrink-0" />
            <input
              ref={inputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Type to search..."
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {search && (
              <button onClick={() => setSearch("")} className="text-muted-foreground hover:text-foreground">
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="max-h-[250px] overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No members found</p>
            ) : (
              filtered.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    onSelect(m.id);
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors cursor-pointer flex items-center justify-between"
                >
                  <span className="font-medium">{m.name}</span>
                  <span className="text-xs text-muted-foreground truncate ml-2 max-w-[120px]">{m.company}</span>
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>
      <Button variant="ghost" size="sm" onClick={onCancel} className="h-8 w-8 p-0 shrink-0">
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}

// --- Role Edit Dialog ---

interface RoleEditDialogProps {
  role: RoleDefinition;
  chapterId: string;
  onClose: () => void;
  onRequestDelete: () => void;
}

function RoleEditDialog({ role, chapterId, onClose, onRequestDelete }: RoleEditDialogProps) {
  const updateRole = useUpdateRole(chapterId);
  const updateSlides = useUpdateSlideMappings(chapterId);
  const { data: health } = useSlideHealth(chapterId);

  const [name, setName] = useState(role.name);
  const [allowMultiple, setAllowMultiple] = useState(role.allowMultiple);
  const [frequency, setFrequency] = useState(role.frequency);
  const [slideSettingsOpen, setSlideSettingsOpen] = useState(false);
  const [slideMappings, setSlideMappings] = useState<SlideMappingDraft[]>(
    role.slideMappings.map((m) => ({
      slideId: m.slideId,
      displayOrder: m.displayOrder,
      templateKey: readMappingTemplateKey(m),
    }))
  );

  const originalMappings = useMemo<SlideMappingDraft[]>(
    () => role.slideMappings.map((m) => ({
      slideId: m.slideId,
      displayOrder: m.displayOrder,
      templateKey: readMappingTemplateKey(m),
    })),
    [role.slideMappings],
  );

  // Any row missing a templateKey blocks Save — legacy rows need an explicit
  // choice before we persist so the generator no longer has to fall back to
  // the catalog default silently.
  const missingTemplateCount = slideMappings.filter((m) => !m.templateKey).length;

  const handleSave = async () => {
    await updateRole.mutateAsync({
      roleId: role.id,
      name,
      allowMultiple,
      frequency,
    });
    const mappingsChanged =
      slideMappings.length !== originalMappings.length ||
      slideMappings.some((m, i) =>
        m.slideId !== originalMappings[i].slideId ||
        m.displayOrder !== originalMappings[i].displayOrder ||
        m.templateKey !== originalMappings[i].templateKey
      );
    if (mappingsChanged) {
      // Pre-check exclusivity against latest slide-health: if any mapping is
      // already owned by a different role, abort with a conflict toast so the
      // admin can refresh. Server enforces the same rule (409) as a backstop.
      const conflict = slideMappings.find((m) => {
        const row = health?.rows?.find((r) => r.slideId === m.slideId);
        return row?.linkedRole && row.linkedRole.id !== role.id;
      });
      if (conflict) {
        toast.error("This slide is now linked to another role. Refresh to see latest.");
        return;
      }
      try {
        // Cast widens the mutation's accepted shape to include templateKey;
        // the API (slide-mappings/route.ts) accepts it on each mapping entry.
        await updateSlides.mutateAsync({
          roleId: role.id,
          mappings: slideMappings as unknown as {
            slideId: string;
            displayOrder: number;
            displayMode?: SlideDisplayMode;
          }[],
        });
      } catch (err) {
        if (isConflictError(err)) {
          const conflictBody = err.body as
            | { conflictSlide?: string; owningRole?: { name?: string } | null }
            | null;
          const slideLabel = conflictBody?.conflictSlide
            ? (SLIDE_LABEL_MAP.get(conflictBody.conflictSlide) ?? conflictBody.conflictSlide)
            : "this slide";
          const owningRoleName = conflictBody?.owningRole?.name ?? "another role";
          toast.error(
            `Slide "${slideLabel}" is now linked to "${owningRoleName}". Refresh to see latest.`
          );
        } else {
          toast.error(err instanceof Error ? err.message : "Failed to save slide mappings");
        }
        return;
      }
    }
    onClose();
  };

  const handleDeactivate = async () => {
    await updateRole.mutateAsync({
      roleId: role.id,
      isActive: !role.isActive,
    });
    onClose();
  };

  const removeSlideMapping = (index: number) => {
    setSlideMappings((prev) => prev.filter((_, i) => i !== index));
  };

  const isPending = updateRole.isPending || updateSlides.isPending;

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Edit Role: {role.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2 overflow-y-auto flex-1 min-h-0">
          <div className="space-y-2">
            <Label htmlFor="role-name">Role Name</Label>
            <Input
              id="role-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter role name"
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="allow-multiple"
              checked={allowMultiple}
              onCheckedChange={(checked) => setAllowMultiple(checked === true)}
            />
            <Label htmlFor="allow-multiple" className="text-sm font-normal">
              Allow multiple members in this role
            </Label>
          </div>

          <div className="space-y-2">
            <Label>Frequency</Label>
            <Select value={frequency} onValueChange={(v) => setFrequency(v as "WEEKLY" | "MONTHLY" | "TENURE")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="WEEKLY">Weekly</SelectItem>
                <SelectItem value="MONTHLY">Monthly</SelectItem>
                <SelectItem value="TENURE">Tenure</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Slide Settings */}
          <Collapsible open={slideSettingsOpen} onOpenChange={setSlideSettingsOpen}>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1 text-xs text-muted-foreground px-0">
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", slideSettingsOpen && "rotate-180")} />
                Slide Settings
                {slideMappings.length > 0 && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 ml-1">{slideMappings.length} linked</Badge>
                )}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="space-y-3 pt-2 pl-1">
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  Display mode (role title / company info / name only) is configured on the role header and applies to all linked slides.
                </p>
                {slideMappings.length > 0 && (
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Linked Slides</Label>
                    <div className="max-h-[260px] overflow-y-auto space-y-1 rounded-md border border-border/50 p-1">
                      {slideMappings.map((mapping, index) => {
                        const catalogKey = SLIDE_SPEC_MAP.get(mapping.slideId)?.templateKey ?? null;
                        const missing = !mapping.templateKey;
                        return (
                          <div
                            key={index}
                            className={cn(
                              "flex items-center gap-2 px-2 py-1.5 rounded text-xs group",
                              missing ? "bg-amber-500/10 border border-amber-500/40" : "hover:bg-muted/50"
                            )}
                          >
                            <div className="flex-1 min-w-0">
                              <div className="truncate font-medium">
                                {SLIDE_LABEL_MAP.get(mapping.slideId) || mapping.slideId}
                              </div>
                            </div>
                            {missing && (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-500 shrink-0"
                                title="Pick a template before saving"
                              >
                                <AlertCircle className="h-3 w-3" />
                                Needs template
                              </span>
                            )}
                            <Select
                              value={mapping.templateKey ?? ""}
                              onValueChange={(v) => {
                                setSlideMappings((prev) =>
                                  prev.map((m, i) => (i === index ? { ...m, templateKey: v } : m))
                                );
                              }}
                            >
                              <SelectTrigger
                                className="h-6 w-[132px] text-[11px] px-2 shrink-0"
                                aria-label={`Template for ${SLIDE_LABEL_MAP.get(mapping.slideId) || mapping.slideId}`}
                              >
                                <SelectValue placeholder="Pick template" />
                              </SelectTrigger>
                              <SelectContent>
                                {TEMPLATE_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                    {opt.label}
                                    {catalogKey === opt.value && (
                                      <span className="text-muted-foreground ml-1.5">(default)</span>
                                    )}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => removeSlideMapping(index)}
                              className="h-5 w-5 p-0 text-muted-foreground hover:text-destructive shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                              aria-label={`Remove slide ${SLIDE_LABEL_MAP.get(mapping.slideId) || mapping.slideId}`}
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                    {missingTemplateCount > 0 && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-500 flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" />
                        {missingTemplateCount} {missingTemplateCount === 1 ? "slide needs" : "slides need"} a template before you can save.
                      </p>
                    )}
                  </div>
                )}
                <SlideAdder
                  existingSlideIds={slideMappings.map((m) => m.slideId)}
                  currentRoleId={role.id}
                  chapterId={chapterId}
                  onAdd={(slideId, templateKey) => {
                    setSlideMappings((prev) => [
                      ...prev,
                      { slideId, displayOrder: prev.length + 1, templateKey },
                    ]);
                  }}
                />
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2 border-t pt-4 shrink-0">
          <div className="flex items-center gap-2 mr-auto">
            <Button
              variant={role.isActive ? "destructive" : "outline"}
              size="sm"
              onClick={handleDeactivate}
              disabled={isPending}
            >
              {role.isActive ? "Deactivate" : "Reactivate"}
            </Button>
            {!role.isActive && (
              <Button
                variant="destructive"
                size="sm"
                onClick={onRequestDelete}
                disabled={isPending}
                className="gap-1"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete permanently
              </Button>
            )}
          </div>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={isPending || !name.trim() || missingTemplateCount > 0}
            className="gap-1"
            title={missingTemplateCount > 0 ? "Set a template on every linked slide before saving" : undefined}
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- SlideAdder Component ---

interface SlideAdderProps {
  existingSlideIds: string[];
  /**
   * Called with the chosen slide AND template key. Both are required — the
   * caller can trust that `templateKey` is a non-empty string from
   * TEMPLATE_OPTIONS (e.g. "single_person" | "multi_person").
   */
  onAdd: (slideId: string, templateKey: string) => void;
  /**
   * When editing an existing role, pass its id. Slides linked to this role are hidden
   * (they are already in `existingSlideIds`); slides linked to OTHER roles are shown
   * but disabled (greyed out) so admins can see the conflict.
   * When creating a new role, pass `null` — every slide linked elsewhere is disabled.
   */
  currentRoleId?: string | null;
  /**
   * R12-followup: chapter scope used to fetch SlideDefinition rows so custom
   * DESIGNATION slides created via /slide-manager show up in the picker too.
   * Required — without it, admin-added DESIGNATION rows (e.g. "Dhurandhar of
   * Kronos") silently disappear from the link UI.
   */
  chapterId: string;
}

interface SlideCandidate {
  id: string;
  label: string;
  disabled: boolean;
  owningRoleName: string | null;
  isCustom: boolean;
}

function SlideAdder({ existingSlideIds, onAdd, currentRoleId = null, chapterId }: SlideAdderProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedSlide, setSelectedSlide] = useState<string | null>(null);
  // Template chosen for the slide currently being added. Seeded from the
  // catalog's stored templateKey when the slide is picked (reduces clicks
  // for the common case) but the admin can still change it before Link.
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: health } = useSlideHealth(chapterId);
  // R12-followup: pull the chapter's full slide list so we can include custom
  // DESIGNATION rows (admin-added via /slide-manager Add Slide). The static
  // SLIDE_CATALOG is the system seed only and silently hides them.
  const { data: slideDefsResp } = useSlideDefinitions(chapterId, false);

  // Build a unified DESIGNATION-only catalog: system seeds keyed off
  // SLIDE_CATALOG (so labels stay consistent across pages), plus any custom
  // DESIGNATION slides from the chapter's SlideDefinition table that aren't
  // already in the catalog.
  const designationSlides = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; label: string; isCustom: boolean }[] = [];
    for (const s of SLIDE_CATALOG) {
      if (s.type !== "DESIGNATION") continue;
      seen.add(s.id);
      out.push({ id: s.id, label: s.label, isCustom: false });
    }
    for (const s of slideDefsResp?.data ?? []) {
      if (s.slideType !== "DESIGNATION") continue;
      if (seen.has(s.slideKey)) continue;
      seen.add(s.slideKey);
      out.push({ id: s.slideKey, label: s.label, isCustom: true });
    }
    return out;
  }, [slideDefsResp]);

  const availableSlides: SlideCandidate[] = useMemo(() => {
    const existingSet = new Set(existingSlideIds);
    const healthBySlide = new Map((health?.rows ?? []).map((r) => [r.slideId, r]));
    return designationSlides
      // Hide slides already linked to THIS role (existing behavior).
      .filter((s) => !existingSet.has(s.id))
      .map((s) => {
        const row = healthBySlide.get(s.id);
        const linkedRole = row?.linkedRole ?? null;
        // Disable if linked to a DIFFERENT role (one-role-per-slide exclusivity).
        const disabled = !!linkedRole && linkedRole.id !== currentRoleId;
        return {
          id: s.id,
          label: s.label,
          disabled,
          owningRoleName: disabled ? linkedRole?.name ?? null : null,
          isCustom: s.isCustom,
        };
      });
  }, [existingSlideIds, designationSlides, health?.rows, currentRoleId]);

  const filtered = useMemo(() => {
    if (!search.trim()) return availableSlides;
    const q = search.toLowerCase();
    return availableSlides.filter(
      (s) => s.label.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)
    );
  }, [availableSlides, search]);

  const handleAdd = () => {
    // Both picks are required — Link button is disabled until that holds,
    // but we re-check here as a belt-and-braces guard.
    if (selectedSlide && selectedTemplate) {
      onAdd(selectedSlide, selectedTemplate);
      setSelectedSlide(null);
      setSelectedTemplate("");
      setSearch("");
      setOpen(false);
    }
  };

  const handlePickSlide = (slideId: string) => {
    setSelectedSlide(slideId);
    // Auto-default the template picker to the catalog's stored templateKey
    // IF it is one of the two offered options; otherwise clear and force an
    // explicit choice. Admin can still change it before clicking Link.
    const catalogKey = SLIDE_SPEC_MAP.get(slideId)?.templateKey ?? "";
    const isOffered = TEMPLATE_OPTIONS.some((o) => o.value === catalogKey);
    setSelectedTemplate(isOffered ? catalogKey : "");
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [open]);

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1 text-xs h-7 w-full justify-start font-normal">
            <Plus className="h-3 w-3" />
            {selectedSlide ? (SLIDE_LABEL_MAP.get(selectedSlide) || selectedSlide) : "Link a slide..."}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[360px] p-0" align="start">
          <div className="flex items-center border-b px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground mr-2 shrink-0" />
            <input
              ref={inputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search slides..."
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {search && (
              <button onClick={() => setSearch("")} className="text-muted-foreground hover:text-foreground">
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="max-h-[250px] overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No slides available</p>
            ) : (
              filtered.map((s) => {
                if (s.disabled) {
                  return (
                    <div
                      key={s.id}
                      aria-disabled="true"
                      aria-label={`${s.label}, already linked to ${s.owningRoleName ?? "another role"}, not selectable`}
                      className="w-full text-left px-3 py-2 text-sm opacity-40 cursor-not-allowed pointer-events-none"
                    >
                      <span className="font-medium">{s.label}</span>
                      <span className="text-xs text-muted-foreground ml-2">
                        {s.owningRoleName ? `— linked to ${s.owningRoleName}` : "— linked to another role"}
                      </span>
                      <span className="text-xs text-muted-foreground ml-2 block">{s.id}</span>
                    </div>
                  );
                }
                return (
                  <button
                    key={s.id}
                    onClick={() => handlePickSlide(s.id)}
                    className={cn(
                      "w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors cursor-pointer",
                      selectedSlide === s.id && "bg-accent"
                    )}
                  >
                    <span className="font-medium">{s.label}</span>
                    <span className="text-xs text-muted-foreground ml-2 block">{s.id}</span>
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>

      {selectedSlide && (
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <Label htmlFor="slide-adder-template" className="text-[10px] text-muted-foreground">
              Template
            </Label>
            <Select value={selectedTemplate} onValueChange={setSelectedTemplate}>
              <SelectTrigger
                id="slide-adder-template"
                className="h-8 text-xs"
                aria-label="Pick template for the slide being linked"
              >
                <SelectValue placeholder="Pick a template..." />
              </SelectTrigger>
              <SelectContent>
                {TEMPLATE_OPTIONS.map((opt) => {
                  const catalogKey = SLIDE_SPEC_MAP.get(selectedSlide)?.templateKey ?? "";
                  const isCatalogDefault = opt.value === catalogKey;
                  return (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                      {isCatalogDefault && (
                        <span className="text-muted-foreground ml-1.5">(default)</span>
                      )}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          <Button
            size="sm"
            onClick={handleAdd}
            disabled={!selectedTemplate}
            className="h-8 text-xs gap-1 self-end"
            title={!selectedTemplate ? "Pick a template to enable" : undefined}
          >
            <Plus className="h-3 w-3" />
            Link
          </Button>
        </div>
      )}
    </div>
  );
}

// --- Role Create Dialog ---

interface RoleCreateDialogProps {
  chapterId: string;
  onClose: () => void;
}

function RoleCreateDialog({ chapterId, onClose }: RoleCreateDialogProps) {
  const createRole = useCreateRole(chapterId);
  const updateSlides = useUpdateSlideMappings(chapterId);
  const { data: health } = useSlideHealth(chapterId);

  const [name, setName] = useState("");
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [frequency, setFrequency] = useState<string>("WEEKLY");
  const [slideMappings, setSlideMappings] = useState<SlideMappingDraft[]>([]);
  const missingTemplateCount = slideMappings.filter((m) => !m.templateKey).length;

  // Auto-suggest slides when name changes — DESIGNATION slides only, and
  // exclude any already linked to another role.
  const suggestedSlides = useMemo(() => {
    if (!name.trim()) return [];
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const existingIds = new Set(slideMappings.map((m) => m.slideId));
    const linkedElsewhere = new Set(
      (health?.rows ?? [])
        .filter((r) => r.linkedRole)
        .map((r) => r.slideId)
    );
    return SLIDE_CATALOG.filter((s) => s.type === "DESIGNATION").filter((s) => {
      if (existingIds.has(s.id)) return false;
      if (linkedElsewhere.has(s.id)) return false;
      const slideSlug = s.id.replace(/^slide_\d+[a-z]?_/, "").replace(/_\d+$/, "");
      return slideSlug.includes(slug) || slug.includes(slideSlug) || s.label.toLowerCase().includes(name.toLowerCase());
    });
  }, [name, slideMappings, health?.rows]);

  const handleCreate = async () => {
    // New role has no id yet, so any slide linked to ANY other role conflicts.
    const conflict = slideMappings.find((m) => {
      const row = health?.rows?.find((r) => r.slideId === m.slideId);
      return !!row?.linkedRole;
    });
    if (conflict) {
      toast.error("This slide is now linked to another role. Refresh to see latest.");
      return;
    }
    const result = await createRole.mutateAsync({ name, allowMultiple, frequency });
    // Link slides if any were added
    if (slideMappings.length > 0 && result?.data?.id) {
      try {
        // Cast widens to include templateKey; the API accepts it per-mapping.
        await updateSlides.mutateAsync({
          roleId: result.data.id,
          mappings: slideMappings as unknown as {
            slideId: string;
            displayOrder: number;
            displayMode?: SlideDisplayMode;
          }[],
        });
      } catch (err) {
        if (isConflictError(err)) {
          const conflictBody = err.body as
            | { conflictSlide?: string; owningRole?: { name?: string } | null }
            | null;
          const slideLabel = conflictBody?.conflictSlide
            ? (SLIDE_LABEL_MAP.get(conflictBody.conflictSlide) ?? conflictBody.conflictSlide)
            : "this slide";
          const owningRoleName = conflictBody?.owningRole?.name ?? "another role";
          toast.error(
            `Slide "${slideLabel}" is now linked to "${owningRoleName}". Refresh to see latest.`
          );
        } else {
          toast.error(err instanceof Error ? err.message : "Failed to save slide mappings");
        }
        return;
      }
    }
    onClose();
  };

  const addSuggestedSlide = (slideId: string) => {
    // Auto-seed templateKey from the catalog when the catalog value is one of
    // the offered options; otherwise leave null so the admin is forced to
    // pick explicitly (row shows the "Needs template" warning).
    const catalogKey = SLIDE_SPEC_MAP.get(slideId)?.templateKey ?? null;
    const seed = catalogKey && TEMPLATE_OPTIONS.some((o) => o.value === catalogKey) ? catalogKey : null;
    setSlideMappings((prev) => [
      ...prev,
      { slideId, displayOrder: prev.length + 1, templateKey: seed },
    ]);
  };

  const removeSlide = (index: number) => {
    setSlideMappings((prev) => prev.filter((_, i) => i !== index));
  };

  const isPending = createRole.isPending || updateSlides.isPending;

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Add New Role</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2 overflow-y-auto flex-1 min-h-0">
          <div className="space-y-2">
            <Label htmlFor="new-role-name">Role Name</Label>
            <Input
              id="new-role-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter role name"
              autoFocus
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="new-allow-multiple"
              checked={allowMultiple}
              onCheckedChange={(checked) => setAllowMultiple(checked === true)}
            />
            <Label htmlFor="new-allow-multiple" className="text-sm font-normal">
              Allow multiple members in this role
            </Label>
          </div>

          <div className="space-y-2">
            <Label>Frequency</Label>
            <Select value={frequency} onValueChange={setFrequency}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="WEEKLY">Weekly</SelectItem>
                <SelectItem value="MONTHLY">Monthly</SelectItem>
                <SelectItem value="TENURE">Tenure</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Linked slides */}
          {slideMappings.length > 0 && (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Linked Slides</Label>
              <div className="space-y-1">
                {slideMappings.map((m, index) => {
                  const catalogKey = SLIDE_SPEC_MAP.get(m.slideId)?.templateKey ?? null;
                  const missing = !m.templateKey;
                  return (
                    <div
                      key={m.slideId}
                      className={cn(
                        "flex items-center gap-2 px-2 py-1 rounded text-xs",
                        missing ? "bg-amber-500/10 border border-amber-500/40" : "bg-muted/50"
                      )}
                    >
                      <span className="flex-1 truncate font-medium">{SLIDE_LABEL_MAP.get(m.slideId) || m.slideId}</span>
                      {missing && (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-500 shrink-0"
                          title="Pick a template before creating"
                        >
                          <AlertCircle className="h-3 w-3" />
                          Needs template
                        </span>
                      )}
                      <Select
                        value={m.templateKey ?? ""}
                        onValueChange={(v) => {
                          setSlideMappings((prev) =>
                            prev.map((row, i) => (i === index ? { ...row, templateKey: v } : row))
                          );
                        }}
                      >
                        <SelectTrigger
                          className="h-6 w-[132px] text-[11px] px-2 shrink-0"
                          aria-label={`Template for ${SLIDE_LABEL_MAP.get(m.slideId) || m.slideId}`}
                        >
                          <SelectValue placeholder="Pick template" />
                        </SelectTrigger>
                        <SelectContent>
                          {TEMPLATE_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value} className="text-xs">
                              {opt.label}
                              {catalogKey === opt.value && (
                                <span className="text-muted-foreground ml-1.5">(default)</span>
                              )}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeSlide(index)}
                        className="h-5 w-5 p-0 text-muted-foreground hover:text-destructive"
                        aria-label={`Remove slide ${SLIDE_LABEL_MAP.get(m.slideId) || m.slideId}`}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  );
                })}
              </div>
              {missingTemplateCount > 0 && (
                <p className="text-[10px] text-amber-600 dark:text-amber-500 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" />
                  {missingTemplateCount} {missingTemplateCount === 1 ? "slide needs" : "slides need"} a template before you can create.
                </p>
              )}
            </div>
          )}

          {/* Auto-suggested slides */}
          {suggestedSlides.length > 0 && (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                Suggested Slides ({suggestedSlides.length} match{suggestedSlides.length !== 1 ? "es" : ""})
              </Label>
              <div className="max-h-[120px] overflow-y-auto space-y-1 rounded-md border border-dashed border-border/50 p-1">
                {suggestedSlides.slice(0, 10).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => addSuggestedSlide(s.id)}
                    className="w-full text-left px-2 py-1 rounded text-xs hover:bg-accent transition-colors cursor-pointer flex items-center gap-2"
                  >
                    <Plus className="h-3 w-3 text-muted-foreground shrink-0" />
                    <span className="font-medium truncate">{s.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Manual slide adder */}
          <SlideAdder
            existingSlideIds={slideMappings.map((m) => m.slideId)}
            currentRoleId={null}
            chapterId={chapterId}
            onAdd={(slideId, templateKey) => {
              setSlideMappings((prev) => [
                ...prev,
                { slideId, displayOrder: prev.length + 1, templateKey },
              ]);
            }}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={isPending || !name.trim() || missingTemplateCount > 0}
            className="gap-1"
            title={missingTemplateCount > 0 ? "Set a template on every linked slide before creating" : undefined}
          >
            {createRole.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Role
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
