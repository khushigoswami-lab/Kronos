"use client";

import { useState, useMemo, useCallback, useRef, useEffect, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { actorCacheScope } from "@/lib/authorization/cache-scope";
import { RoleDefinitionDialog } from "@/components/roles/RoleDefinitionDialog";
import { FieldsUnderPhotoControl } from "@/components/roles/FieldsUnderPhotoControl";
import { assignmentSaveRows } from "@/components/roles/assignment-retention";
import { BulkSlideLinkDialog } from "@/components/roles/BulkSlideLinkDialog";
import { DisplayModeSelect } from "@/components/roles/DisplayModeSelect";
import { useSearchParams } from "next/navigation";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useDesignations, useSaveDesignations, type Designation } from "@/hooks/useDesignations";
import {
  useRoleDefinitions,
  useUpdateRole,
  useDeleteRole,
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
  AlertCircle,
  ChevronDown,
  Crown,
  Download,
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
import { SLIDE_LABEL_MAP, SLIDE_SPEC_MAP } from "@/lib/ppt-slides";
import { sortRolesForManage } from "@/lib/designations/sort-roles-for-manage";
import { summarizeAssignments } from "@/lib/designations/summarize-assignments";
import { findDuplicateAssignments } from "@/lib/designations/find-duplicate-assignments";
import { countAssignmentChanges } from "@/lib/designations/count-assignment-changes";
import { isMemberInactive } from "@/lib/designations/is-member-inactive";
import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
import { assignmentsCsvFileName, buildAssignmentsCsv } from "@/lib/designations/assignments-export";
import { downloadTextFile } from "@/lib/export/download-text";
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
  id?: string;
  isPrimary: boolean;
  order: number;
  roleDefinitionId: string;
  memberId: string;
  memberName: string;
  /** True when the holder is no longer ACTIVE in BNI (K3.1). */
  memberInactive?: boolean;
  title?: string | null;
}

// --- Constants ---

function InactiveInBniBadge() {
  return (
    <Badge
      variant="outline"
      className="shrink-0 border-amber-500/40 bg-amber-500/10 text-[10px] font-medium text-amber-700 dark:text-amber-400"
      data-testid="inactive-in-bni-badge"
    >
      Inactive in BNI
    </Badge>
  );
}

const FREQUENCY_GROUPS = [
  { key: "WEEKLY" as const, label: "Review Weekly", description: "These roles typically change each meeting", color: "text-amber-500", bgColor: "bg-amber-500" },
  { key: "MONTHLY" as const, label: "Review Monthly", description: "Check these at the start of each month", color: "text-blue-500", bgColor: "bg-blue-500" },
  { key: "TENURE" as const, label: "Tenure Roles", description: "Fixed for the current leadership term", color: "text-green-500", bgColor: "bg-green-500" },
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
  const { data: session } = useSession(); const { selectedChapterId } = useChapterContext();
  const scope = actorCacheScope(session?.user, selectedChapterId);
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <DesignationsPageInner key={scope} />
    </Suspense>
  );
}

type FrequencyTabValue = "ALL" | "WEEKLY" | "MONTHLY" | "TENURE" | "MANAGE";

function DesignationsPageInner() {
  const searchParams = useSearchParams();
  const highlightRoleId = searchParams.get("highlight");
  const { selectedChapterId, selectedChapter } = useChapterContext();
  // Always fetch inactive roles too — frequency groups filter to active only, Manage Roles shows all.
  const { data: rolesData, isLoading: loadingRoles, isError: rolesFailed } = useRoleDefinitions(selectedChapterId, { includeInactive: true });
  const { data: designationsData, isLoading: loadingDesignations, isError: designationsFailed } = useDesignations(selectedChapterId);
  const { data: membersData, isLoading: loadingMembers } = useMembers(selectedChapterId, { status: "ACTIVE", limit: 100 });
  const { data: slideDefinitions, isLoading: loadingSlides, isError: slidesFailed } = useSlideDefinitions(selectedChapterId, false, true, true);
  const archivedSlideKeys = useMemo(() => new Set(
    (slideDefinitions?.data ?? []).filter(slide => slide.isArchived).map(slide => slide.slideKey),
  ), [slideDefinitions]);
  const saveMutation = useSaveDesignations(selectedChapterId);
  // D3 export gate inputs. Role and slide-link writes do not go through saveMutation, so every write that carries this
  // chapter's assignment-writes key is counted (unrelated mutations of the app are not). Their invalidations leave a
  // refetch running after the write itself has finished, so the refetches are counted too.
  const writesPending = useIsMutating({ mutationKey: assignmentWriteKey(selectedChapterId) });
  const readsPending =
    useIsFetching({ queryKey: ["role-definitions", selectedChapterId] }) +
    useIsFetching({ queryKey: ["designations", selectedChapterId] }) +
    useIsFetching({ queryKey: ["slide-definitions", selectedChapterId] });

  const { data: session } = useSession();
  const canManageProtectedRoles = session?.user?.role === "SUPER_ADMIN" || session?.user?.role === "CHAPTER_ADMIN";
  // Session values control presentation; every write independently resolves the
  // current chapter assignment capability and protected-role policy on server.
  const canManageRoles = canManageProtectedRoles || (session?.user?.role === "LT_MEMBER" && (
    session.user.designations?.includes("showrunner") || session.user.allowedPages?.includes("/showrunner")
  ));
  const [bulkOpen, setBulkOpen] = useState(false);
  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  // Snapshot of the last-known-saved state. Used to compute the unsaved-change
  // count shown in the sticky save bar — i.e. "3 unsaved changes" (adds +
  // removes + retitles vs. this baseline). Seeded from the server on mount
  // and refreshed in handleSave after a successful write.
  const [baselineAssignments, setBaselineAssignments] = useState<RoleAssignment[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [identityRefreshRequired, setIdentityRefreshRequired] = useState(false);
  const [savingAssignments, setSavingAssignments] = useState(false);
  const assignmentLock = useRef<"idle" | "saving" | "reload">("idle");
  const [hasChanges, setHasChanges] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleDefinition | null>(null);
  const [creatingRole, setCreatingRole] = useState(false);
  const [deletingRole, setDeletingRole] = useState<RoleDefinition | null>(null);
  // Client-side id of the most recently added assignment — used to auto-focus
  // its sub-role title input (only for allowMultiple roles).
  const [justAddedClientId, setJustAddedClientId] = useState<string | null>(null);

  const roleDefinitions = useMemo(() => rolesData?.data ?? [], [rolesData]);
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
        clientId: newClientId(), id: d.id, isPrimary: d.isPrimary, order: d.order,
        roleDefinitionId: d.roleDefinitionId,
        memberId: d.memberId,
        memberName: `${d.member.firstName} ${d.member.lastName}`,
        memberInactive: isMemberInactive(d.member.status),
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
    if (assignmentLock.current !== "idle") return;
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
        clientId: newId, isPrimary: false, order: assignments.filter((a) => a.roleDefinitionId === roleDefId).length,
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
    if (assignmentLock.current !== "idle") return;
    setAssignments((prev) => prev.filter((a) => a.clientId !== clientId));
    setHasChanges(true);
  }, []);

  const setAssignmentTitle = useCallback((clientId: string, title: string) => {
    if (assignmentLock.current !== "idle") return;
    setAssignments((prev) =>
      prev.map((a) => (a.clientId === clientId ? { ...a, title } : a))
    );
    setHasChanges(true);
  }, []);

  const reorderAssignmentsInRole = useCallback(
    (roleDefId: string, activeClientId: string, overClientId: string) => {
    if (assignmentLock.current !== "idle") return;
      setAssignments((prev) => {
        const inRole = prev.filter((a) => a.roleDefinitionId === roleDefId);
        const oldIndex = inRole.findIndex((a) => a.clientId === activeClientId);
        const newIndex = inRole.findIndex((a) => a.clientId === overClientId);
        if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return prev;
        const reordered = arrayMove(inRole, oldIndex, newIndex).map((row, index) => ({ ...row, order: index }));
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
    if (!canManageRoles || !selectedChapterId || assignmentLock.current !== "idle") return;
    if (hasDuplicates) {
      toast.error("Some members are assigned twice with the same sub-role. Type a distinct sub-role for each highlighted row.");
      return;
    }
    assignmentLock.current = "saving";
    setSavingAssignments(true);
    try {
      const saved = await saveMutation.mutateAsync({
        chapterId: selectedChapterId,
        assignments: assignmentSaveRows(assignments, baselineAssignments, new Set(roleDefinitions.filter((role) => !role.isActive).map((role) => role.id))),
      });
      const persisted = saved.data.map((row) => ({ clientId: newClientId(), id: row.id, roleDefinitionId: row.roleDefinitionId, memberId: row.memberId, memberName: `${row.member.firstName} ${row.member.lastName}`, memberInactive: isMemberInactive(row.member.status), title: row.title, isPrimary: row.isPrimary, order: row.order }));
      setAssignments(persisted);
      setBaselineAssignments(persisted);
      setHasChanges(false);
      toast.success("Assignments saved");
    } catch (err) {
      if (err && typeof err === "object" && "writeApplied" in err) { assignmentLock.current = "reload"; setIdentityRefreshRequired(true); }
      toast.error(err instanceof Error ? err.message : "Failed to save assignments");
    } finally {
      if (assignmentLock.current === "saving") assignmentLock.current = "idle";
      setSavingAssignments(false);
    }
  }, [canManageRoles, selectedChapterId, hasDuplicates, saveMutation, assignments, baselineAssignments, roleDefinitions, identityRefreshRequired]);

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

  // D3 export: only fully loaded, SAVED data may be exported. A read that failed (no member.read or ppt.read, offline)
  // would otherwise give a file that looks complete but lists every role as Unassigned.
  const exportBlockedReason = (() => {
    if (loadingSlides) return "Still Loading Slides";
    if (rolesFailed || designationsFailed || slidesFailed || !rolesData || !designationsData || !slideDefinitions?.data) {
      return "Not All Assignment Data Could Be Read, So Nothing Can Be Exported";
    }
    if (!initialized) return "Still Loading Assignments";
    if (savingAssignments || saveMutation.isPending || writesPending > 0)
      return "Saving in Progress";
    if (readsPending > 0) return "Still Loading Assignment Data";
    if (identityRefreshRequired) return "Reload This Page First";
    if (hasChanges) return "Save Your Changes First";
    return null;
  })();
  // baselineAssignments is the last saved state; unsaved edits in `assignments` are never exported.
  const exportInput = slideDefinitions?.data
    ? { roles: roleDefinitions, holders: baselineAssignments, slides: slideDefinitions.data }
    : null;

  const handleExportCsv = () => {
    if (exportBlockedReason !== null || !exportInput) return;
    try {
      downloadTextFile(assignmentsCsvFileName(selectedChapter?.slug, new Date()), buildAssignmentsCsv(exportInput));
    } catch {
      toast.error("The Export File Could Not Be Created. Try Again.");
    }
  };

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
        isSaving={saveMutation.isPending || savingAssignments}
        canSave={Boolean(canManageRoles) && !hasDuplicates && !identityRefreshRequired}
        disabledReason={identityRefreshRequired ? "Assignments were saved. Reload this page before editing again." : hasDuplicates ? "Resolve duplicate sub-roles before saving" : undefined}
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
        {/* Export sits outside the editing fieldset: anyone who can read this page's data may export it. */}
        <div className="flex flex-wrap items-center gap-2">
          {exportBlockedReason !== null && (
            <span id="assignments-export-status" className="text-xs text-muted-foreground">{exportBlockedReason}</span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={exportBlockedReason !== null}
            aria-describedby={exportBlockedReason !== null ? "assignments-export-status" : undefined}
          >
            <Download className="h-4 w-4 mr-1" aria-hidden="true" />
            Export CSV
          </Button>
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
      <fieldset disabled={!canManageRoles || savingAssignments || identityRefreshRequired} inert={!canManageRoles || savingAssignments || identityRefreshRequired} className="min-w-0">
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
                        archivedSlideKeys={archivedSlideKeys}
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
                  archivedSlideKeys={archivedSlideKeys}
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
                      disabled={!canManageProtectedRoles || role.assigneeCount > 0}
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
          {roleDefinitions.filter((role) => !role.isActive && getAssignmentsForRole(role.id).length).map((role) => <section key={role.id} aria-label={`Retained inactive assignments for ${role.name}`} className="mt-4 rounded-md border p-3"><h3 className="font-medium">{role.name} — inactive, assignments retained read-only</h3><ul>{getAssignmentsForRole(role.id).map((row) => <li key={row.clientId} className="text-sm">{row.memberName}{row.title ? ` · ${row.title}` : ""}{row.isPrimary ? " · Primary" : ""}</li>)}</ul></section>)}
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
          </div>
        </TabsContent>
      </Tabs>
      </fieldset>

      <Button variant="outline" disabled={!canManageRoles} onClick={() => setBulkOpen(true)}>Link roles to slides</Button>
      <BulkSlideLinkDialog chapterId={selectedChapterId} actorUserId={session?.user?.id ?? null} permissionRevision={session?.user?.permissionRevision} chapterName={selectedChapter?.name ?? `Selected chapter (${selectedChapterId})`} open={bulkOpen} onOpenChange={setBulkOpen} />
      {/* Edit Role Dialog */}
      {editingRole && (
        <RoleDefinitionDialog
          role={editingRole}
          chapterId={selectedChapterId}
          onClose={() => setEditingRole(null)}
        />
      )}

      {/* Create Role Dialog */}
      {creatingRole && (
        <RoleDefinitionDialog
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
  archivedSlideKeys: Set<string>;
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

function RoleSection({ role, archivedSlideKeys, chapterId, assignments, members, justAddedClientId, duplicateClientIds, onAdd, onRemove, onReorder, onTitleChange, onRequestEdit, onRequestDelete, cardRef, highlightActive }: RoleSectionProps) {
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

  const linkedSlideMappings = role.slideMappings.filter(mapping => !archivedSlideKeys.has(mapping.slideId));
  const showDisplayMode = linkedSlideMappings.length > 0;
  const hasMultiSlide = linkedSlideMappings.some((m) => {
    const fromMapping = m.templateKey;
    const fromCatalog = SLIDE_SPEC_MAP.get(m.slideId)?.templateKey ?? "";
    return MULTI_SLIDE_TEMPLATES.has(fromMapping || fromCatalog);
  });
  const showMaxPerSlide = role.allowMultiple && hasMultiSlide;
  const isChampionsRole = linkedSlideMappings.some(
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
                <Label className="text-xs">Subtitle shown under member names</Label>
                <DisplayModeSelect
                  value={role.displayMode}
                  onValueChange={handleDisplayModeChange}
                  disabled={updateRole.isPending}
                  ariaLabel="Slide display mode"
                  compact
                />
              </div>
            )}

            {showDisplayMode && <FieldsUnderPhotoControl chapterId={chapterId} role={role} />}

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

            {linkedSlideMappings.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">
                  Linked to {linkedSlideMappings.length} slide
                  {linkedSlideMappings.length === 1 ? "" : "s"}
                </p>
                <div className="max-h-[120px] overflow-y-auto space-y-0.5">
                  {linkedSlideMappings.map((m) => (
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
              {a.memberInactive && <InactiveInBniBadge />}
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
        {assignment.memberInactive && <InactiveInBniBadge />}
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
            disabled={assignment.memberInactive}
            title={assignment.memberInactive ? "Inactive in BNI: remove or replace this person to change the assignment" : undefined}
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
