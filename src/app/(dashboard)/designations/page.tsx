"use client";

import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useDesignations, useSaveDesignations, type Designation } from "@/hooks/useDesignations";
import { useRoleDefinitions, useCreateRole, useUpdateRole, useUpdateSlideMappings, type RoleDefinition } from "@/hooks/useRoleDefinitions";
import { useMembers } from "@/hooks/useMembers";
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
  AlertCircle,
  ChevronDown,
  Crown,
  GripVertical,
  Loader2,
  Plus,
  Save,
  Search,
  Settings,
  Star,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PPT_SLIDES, SLIDE_LABEL_MAP } from "@/lib/ppt-slides";

// --- Types ---

interface RoleAssignment {
  roleDefinitionId: string;
  memberId: string;
  isPrimary: boolean;
  memberName: string;
}

// --- Constants ---

const FREQUENCY_GROUPS = [
  { key: "WEEKLY" as const, label: "Review Weekly", description: "These roles typically change each meeting", color: "text-amber-500", bgColor: "bg-amber-500" },
  { key: "MONTHLY" as const, label: "Review Monthly", description: "Check these at the start of each month", color: "text-blue-500", bgColor: "bg-blue-500" },
  { key: "TENURE" as const, label: "Tenure Roles", description: "Fixed for the current leadership term", color: "text-green-500", bgColor: "bg-green-500" },
];

const SLIDE_TEMPLATE_OPTIONS = [
  { value: "single_person", label: "Single Person" },
  { value: "multi_person", label: "Multi Person" },
];

// --- Helpers ---

function needsReview(frequency: string, lastUpdated: string | null): boolean {
  if (!lastUpdated) return false;
  const days = (Date.now() - new Date(lastUpdated).getTime()) / (1000 * 60 * 60 * 24);
  if (frequency === "WEEKLY") return days > 7;
  if (frequency === "MONTHLY") return days > 30;
  return false;
}

const TEMPLATE_LABELS: Record<string, string> = {
  single_person: "Single Person",
  multi_person: "Multi Person",
  side_by_side: "Side by Side",
  grid: "Grid",
  committee: "Committee",
};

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

// --- Page Component ---

export default function DesignationsPage() {
  const { selectedChapterId } = useChapterContext();
  const { data: rolesData, isLoading: loadingRoles } = useRoleDefinitions(selectedChapterId);
  const { data: designationsData, isLoading: loadingDesignations } = useDesignations(selectedChapterId);
  const { data: membersData, isLoading: loadingMembers } = useMembers(selectedChapterId, { status: "ACTIVE", limit: 100 });
  const saveMutation = useSaveDesignations();

  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [manageRolesOpen, setManageRolesOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleDefinition | null>(null);
  const [creatingRole, setCreatingRole] = useState(false);

  const roleDefinitions = useMemo(() => rolesData?.data ?? [], [rolesData]);

  // Initialize local state from server data
  useEffect(() => {
    if (designationsData && !initialized) {
      const initial: RoleAssignment[] = designationsData.data.map((d: Designation) => ({
        roleDefinitionId: d.roleDefinitionId,
        memberId: d.memberId,
        isPrimary: d.isPrimary,
        memberName: `${d.member.firstName} ${d.member.lastName}`,
      }));
      setAssignments(initial);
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

    if (assignments.some((a) => a.memberId === memberId && a.roleDefinitionId === roleDefId)) return;

    const role = roleDefinitions.find((r) => r.id === roleDefId);
    const existing = getAssignmentsForRole(roleDefId);

    setAssignments((prev) => [
      ...prev,
      {
        roleDefinitionId: roleDefId,
        memberId,
        isPrimary: existing.length === 0 || !(role?.allowMultiple),
        memberName: member.name,
      },
    ]);
    setHasChanges(true);
  }, [members, assignments, roleDefinitions, getAssignmentsForRole]);

  const removeMemberFromRole = useCallback((memberId: string, roleDefId: string) => {
    setAssignments((prev) => {
      const filtered = prev.filter((a) => !(a.memberId === memberId && a.roleDefinitionId === roleDefId));
      const roleMembers = filtered.filter((a) => a.roleDefinitionId === roleDefId);
      if (roleMembers.length > 0 && !roleMembers.some((a) => a.isPrimary)) {
        roleMembers[0].isPrimary = true;
      }
      return filtered;
    });
    setHasChanges(true);
  }, []);

  const togglePrimary = useCallback((memberId: string, roleDefId: string) => {
    setAssignments((prev) =>
      prev.map((a) => {
        if (a.roleDefinitionId !== roleDefId) return a;
        return { ...a, isPrimary: a.memberId === memberId };
      })
    );
    setHasChanges(true);
  }, []);

  const handleSave = async () => {
    if (!selectedChapterId) return;
    await saveMutation.mutateAsync({
      chapterId: selectedChapterId,
      assignments: assignments.map((a) => ({
        roleDefinitionId: a.roleDefinitionId,
        memberId: a.memberId,
        isPrimary: a.isPrimary,
      })),
    });
    setHasChanges(false);
  };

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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Crown className="h-6 w-6" />
            Designations
          </h1>
          <p className="text-muted-foreground mt-1">
            Assign chapter roles and leadership positions. These feed into PPT slides automatically.
          </p>
        </div>
        <Button
          onClick={handleSave}
          disabled={!hasChanges || saveMutation.isPending}
          className="gap-2"
        >
          {saveMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save Changes
        </Button>
      </div>

      {/* Summary badges */}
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
        {hasChanges && (
          <Badge variant="default" className="gap-1 bg-amber-500 hover:bg-amber-600">
            Unsaved changes
          </Badge>
        )}
      </div>

      {/* Role groups by frequency */}
      {FREQUENCY_GROUPS.map((group) => {
        const groupRoles = roleDefinitions.filter((r) => r.frequency === group.key && r.isActive);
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
                    assignments={getAssignmentsForRole(role.id)}
                    members={members}
                    onAdd={addMemberToRole}
                    onRemove={removeMemberFromRole}
                    onTogglePrimary={togglePrimary}
                  />
                ))}
            </CardContent>
          </Card>
        );
      })}

      {/* Manage Roles */}
      <Collapsible open={manageRolesOpen} onOpenChange={setManageRolesOpen}>
        <Card>
          <CollapsibleTrigger asChild>
            <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Settings className="h-5 w-5 text-muted-foreground" />
                  <CardTitle className="text-lg">Manage Roles</CardTitle>
                </div>
                <ChevronDown className={cn("h-5 w-5 text-muted-foreground transition-transform", manageRolesOpen && "rotate-180")} />
              </div>
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="pt-0">
              <div className="space-y-2">
                {roleDefinitions
                  .sort((a, b) => a.displayOrder - b.displayOrder)
                  .map((role) => (
                    <div
                      key={role.id}
                      className={cn(
                        "flex items-center justify-between px-3 py-2.5 rounded-md border",
                        !role.isActive && "opacity-50"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab" />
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
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingRole(role)}
                        className="h-7 text-xs"
                      >
                        Edit
                      </Button>
                    </div>
                  ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCreatingRole(true)}
                className="mt-4 gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Add New Role
              </Button>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Edit Role Dialog */}
      {editingRole && (
        <RoleEditDialog
          role={editingRole}
          chapterId={selectedChapterId}
          onClose={() => setEditingRole(null)}
        />
      )}

      {/* Create Role Dialog */}
      {creatingRole && (
        <RoleCreateDialog
          chapterId={selectedChapterId}
          onClose={() => setCreatingRole(false)}
        />
      )}
    </div>
  );
}

// --- RoleSection Component ---

interface RoleSectionProps {
  role: RoleDefinition;
  assignments: RoleAssignment[];
  members: { id: string; name: string; company: string }[];
  onAdd: (roleDefId: string, memberId: string) => void;
  onRemove: (memberId: string, roleDefId: string) => void;
  onTogglePrimary: (memberId: string, roleDefId: string) => void;
}

function RoleSection({ role, assignments, members, onAdd, onRemove, onTogglePrimary }: RoleSectionProps) {
  const [addingMember, setAddingMember] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const assignedIds = new Set(assignments.map((a) => a.memberId));
  const availableMembers = members.filter((m) => !assignedIds.has(m.id));

  const canAdd = role.allowMultiple || assignments.length === 0;
  const review = needsReview(role.frequency, role.lastUpdated);
  const COMPACT_THRESHOLD = 3;
  const isCompact = assignments.length >= COMPACT_THRESHOLD && !expanded;

  return (
    <div className="border rounded-lg p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-medium text-sm text-foreground">{role.name}</h3>
          {assignments.length > 0 && (
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
              {assignments.length} {assignments.length === 1 ? "member" : "members"}
            </Badge>
          )}
          {role.slideMappings.length > 0 && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 text-muted-foreground">
              {role.slideMappings.length} {role.slideMappings.length === 1 ? "slide" : "slides"}
            </Badge>
          )}
          {review && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-amber-500 text-amber-600">
              Needs review
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-muted-foreground mr-1">
            {timeAgo(role.lastUpdated)}
          </span>
          {canAdd && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAddingMember(true)}
              className="gap-1 text-xs h-7"
            >
              <Plus className="h-3 w-3" />
              Add
            </Button>
          )}
        </div>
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
              key={a.memberId}
              className={cn(
                "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs",
                "bg-muted/70 border",
                a.isPrimary && "border-primary/30 bg-primary/5"
              )}
            >
              {a.isPrimary && <Star className="h-2.5 w-2.5 text-primary fill-primary" />}
              {a.memberName}
            </span>
          ))}
          <span className="text-xs text-primary hover:underline">
            +{assignments.length - 2} more
          </span>
        </button>
      )}

      {/* Expanded member list */}
      {!isCompact && (
        <div className="space-y-1.5">
          {assignments.map((a) => (
            <div
              key={a.memberId}
              className={cn(
                "flex items-center justify-between px-3 py-1.5 rounded-md text-sm",
                "bg-muted/50 border border-transparent",
                a.isPrimary && "border-primary/30 bg-primary/5"
              )}
            >
              <div className="flex items-center gap-2">
                {a.isPrimary && (
                  <Star className="h-3.5 w-3.5 text-primary fill-primary" />
                )}
                <span className="font-medium text-sm">{a.memberName}</span>
                {a.isPrimary && role.allowMultiple && (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">Primary</Badge>
                )}
              </div>
              <div className="flex items-center gap-1">
                {role.allowMultiple && !a.isPrimary && assignments.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onTogglePrimary(a.memberId, role.id)}
                    className="h-6 w-6 p-0 text-muted-foreground hover:text-primary"
                    title="Set as primary"
                  >
                    <Star className="h-3 w-3" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onRemove(a.memberId, role.id)}
                  className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            </div>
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
      )}

      {addingMember && (
        <div className="mt-2">
          <MemberSearchSelect
            members={availableMembers}
            onSelect={(memberId) => {
              onAdd(role.id, memberId);
              setAddingMember(false);
            }}
            onCancel={() => setAddingMember(false)}
          />
        </div>
      )}
    </div>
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
    setTimeout(() => inputRef.current?.focus(), 50);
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
}

function RoleEditDialog({ role, chapterId, onClose }: RoleEditDialogProps) {
  const updateRole = useUpdateRole(chapterId);
  const updateSlides = useUpdateSlideMappings(chapterId);

  const [name, setName] = useState(role.name);
  const [allowMultiple, setAllowMultiple] = useState(role.allowMultiple);
  const [frequency, setFrequency] = useState(role.frequency);
  const [slideSettingsOpen, setSlideSettingsOpen] = useState(false);
  const [slideMappings, setSlideMappings] = useState(
    role.slideMappings.map((m) => ({
      slideTemplateKey: m.slideTemplateKey,
      slideId: m.slideId,
      displayOrder: m.displayOrder,
      displayMode: m.displayMode || "COMPANY_INFO" as "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME",
    }))
  );

  const handleSave = async () => {
    await updateRole.mutateAsync({
      roleId: role.id,
      name,
      allowMultiple,
      frequency,
    });
    if (JSON.stringify(slideMappings) !== JSON.stringify(role.slideMappings.map((m) => ({ slideTemplateKey: m.slideTemplateKey, slideId: m.slideId, displayOrder: m.displayOrder, displayMode: m.displayMode || "ROLE_TITLE" })))) {
      await updateSlides.mutateAsync({
        roleId: role.id,
        mappings: slideMappings,
      });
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
                {slideMappings.length > 0 && (
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Linked Slides</Label>
                    <div className="max-h-[200px] overflow-y-auto space-y-1 rounded-md border border-border/50 p-1">
                      {slideMappings.map((mapping, index) => (
                        <div key={index} className="flex items-center gap-2 px-2 py-1.5 rounded text-xs hover:bg-muted/50 group">
                          <div className="flex-1 min-w-0">
                            <div className="truncate">
                              <span className="font-medium">{SLIDE_LABEL_MAP.get(mapping.slideId) || mapping.slideId}</span>
                              <span className="text-muted-foreground ml-1.5">({TEMPLATE_LABELS[mapping.slideTemplateKey] || mapping.slideTemplateKey})</span>
                            </div>
                            <Select
                              value={mapping.displayMode}
                              onValueChange={(v) => {
                                setSlideMappings((prev) =>
                                  prev.map((m, i) => i === index ? { ...m, displayMode: v as "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME" } : m)
                                );
                              }}
                            >
                              <SelectTrigger className="h-6 text-[10px] mt-1 w-[160px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="ROLE_TITLE">Show Role Title</SelectItem>
                                <SelectItem value="COMPANY_INFO">Show Company Info</SelectItem>
                                <SelectItem value="MEMBER_NAME">Show Member Name</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeSlideMapping(index)}
                            className="h-5 w-5 p-0 text-muted-foreground hover:text-destructive shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <SlideAdder
                  existingSlideIds={slideMappings.map((m) => m.slideId)}
                  onAdd={(slideId, templateKey) => {
                    setSlideMappings((prev) => [
                      ...prev,
                      { slideTemplateKey: templateKey, slideId, displayOrder: prev.length + 1, displayMode: "COMPANY_INFO" as const },
                    ]);
                  }}
                />
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2 border-t pt-4 shrink-0">
          <Button
            variant="destructive"
            size="sm"
            onClick={handleDeactivate}
            disabled={isPending}
            className="mr-auto"
          >
            {role.isActive ? "Deactivate" : "Reactivate"}
          </Button>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isPending || !name.trim()} className="gap-1">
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
  onAdd: (slideId: string, templateKey: string) => void;
}

function SlideAdder({ existingSlideIds, onAdd }: SlideAdderProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedSlide, setSelectedSlide] = useState<string | null>(null);
  const [templateKey, setTemplateKey] = useState("single_person");
  const inputRef = useRef<HTMLInputElement>(null);

  const existingSet = new Set(existingSlideIds);
  const availableSlides = PPT_SLIDES.filter((s) => !existingSet.has(s.id));

  const filtered = useMemo(() => {
    if (!search.trim()) return availableSlides;
    const q = search.toLowerCase();
    return availableSlides.filter(
      (s) => s.label.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)
    );
  }, [availableSlides, search]);

  const handleAdd = () => {
    if (selectedSlide) {
      onAdd(selectedSlide, templateKey);
      setSelectedSlide(null);
      setSearch("");
      setOpen(false);
    }
  };

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setTimeout(() => inputRef.current?.focus(), 50); }}>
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
              filtered.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setSelectedSlide(s.id);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors cursor-pointer",
                    selectedSlide === s.id && "bg-accent"
                  )}
                >
                  <span className="font-medium">{s.label}</span>
                  <span className="text-xs text-muted-foreground ml-2 block">{s.id}</span>
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>

      {selectedSlide && (
        <div className="flex items-end gap-2">
          <div className="space-y-1 flex-1">
            <Label className="text-xs">Template</Label>
            <Select value={templateKey} onValueChange={setTemplateKey}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SLIDE_TEMPLATE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button size="sm" onClick={handleAdd} className="h-8 text-xs gap-1">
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

  const [name, setName] = useState("");
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [frequency, setFrequency] = useState<string>("WEEKLY");
  const [slideMappings, setSlideMappings] = useState<{ slideTemplateKey: string; slideId: string; displayOrder: number; displayMode: "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME" }[]>([]);

  // Auto-suggest slides when name changes
  const suggestedSlides = useMemo(() => {
    if (!name.trim()) return [];
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const existingIds = new Set(slideMappings.map((m) => m.slideId));
    return PPT_SLIDES.filter((s) => {
      if (existingIds.has(s.id)) return false;
      const slideSlug = s.id.replace(/^slide_\d+[a-z]?_/, "").replace(/_\d+$/, "");
      return slideSlug.includes(slug) || slug.includes(slideSlug) || s.label.toLowerCase().includes(name.toLowerCase());
    });
  }, [name, slideMappings]);

  const handleCreate = async () => {
    const result = await createRole.mutateAsync({ name, allowMultiple, frequency });
    // Link slides if any were added
    if (slideMappings.length > 0 && result?.data?.id) {
      await updateSlides.mutateAsync({ roleId: result.data.id, mappings: slideMappings });
    }
    onClose();
  };

  const addSuggestedSlide = (slideId: string) => {
    setSlideMappings((prev) => [
      ...prev,
      { slideTemplateKey: "single_person", slideId, displayOrder: prev.length + 1, displayMode: "COMPANY_INFO" },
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
                {slideMappings.map((m, index) => (
                  <div key={m.slideId} className="flex items-center gap-2 px-2 py-1 rounded text-xs bg-muted/50">
                    <span className="flex-1 truncate font-medium">{SLIDE_LABEL_MAP.get(m.slideId) || m.slideId}</span>
                    <Button variant="ghost" size="sm" onClick={() => removeSlide(index)} className="h-5 w-5 p-0 text-muted-foreground hover:text-destructive">
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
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
            onAdd={(slideId, templateKey) => {
              setSlideMappings((prev) => [
                ...prev,
                { slideTemplateKey: templateKey, slideId, displayOrder: prev.length + 1, displayMode: "COMPANY_INFO" },
              ]);
            }}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isPending || !name.trim()} className="gap-1">
            {createRole.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Role
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
