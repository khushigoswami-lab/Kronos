"use client";

import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useDesignations, useSaveDesignations, ROLE_CONFIG, ROLE_GROUPS, type Designation } from "@/hooks/useDesignations";
import { useMembers } from "@/hooks/useMembers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AlertCircle,
  ChevronDown,
  Crown,
  Loader2,
  Plus,
  Save,
  Search,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { ChapterRole } from "@prisma/client";
import { cn } from "@/lib/utils";

interface RoleAssignment {
  memberId: string;
  role: ChapterRole;
  isPrimary: boolean;
  memberName: string;
}

export default function DesignationsPage() {
  const { selectedChapterId } = useChapterContext();
  const { data: designationsData, isLoading: loadingDesignations } = useDesignations(selectedChapterId);
  const { data: membersData, isLoading: loadingMembers } = useMembers(selectedChapterId, { status: "ACTIVE", limit: 200 });
  const saveMutation = useSaveDesignations();

  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  // Initialize local state from server data
  if (designationsData && !initialized) {
    const initial: RoleAssignment[] = designationsData.data.map((d: Designation) => ({
      memberId: d.memberId,
      role: d.role,
      isPrimary: d.isPrimary,
      memberName: `${d.member.firstName} ${d.member.lastName}`,
    }));
    setAssignments(initial);
    setInitialized(true);
  }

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

  const getAssignmentsForRole = useCallback((role: ChapterRole) => {
    return assignments.filter((a) => a.role === role);
  }, [assignments]);

  const addMemberToRole = useCallback((role: ChapterRole, memberId: string) => {
    const member = members.find((m: { id: string }) => m.id === memberId);
    if (!member) return;

    // Check if already assigned to this role
    if (assignments.some((a) => a.memberId === memberId && a.role === role)) return;

    const roleConfig = ROLE_CONFIG[role];
    const existing = getAssignmentsForRole(role);

    setAssignments((prev) => [
      ...prev,
      {
        memberId,
        role,
        isPrimary: existing.length === 0 || !roleConfig.allowMultiple,
        memberName: member.name,
      },
    ]);
    setHasChanges(true);
  }, [members, assignments, getAssignmentsForRole]);

  const removeMemberFromRole = useCallback((memberId: string, role: ChapterRole) => {
    setAssignments((prev) => {
      const filtered = prev.filter((a) => !(a.memberId === memberId && a.role === role));
      // If we removed the primary, promote the first remaining
      const roleMembers = filtered.filter((a) => a.role === role);
      if (roleMembers.length > 0 && !roleMembers.some((a) => a.isPrimary)) {
        roleMembers[0].isPrimary = true;
      }
      return filtered;
    });
    setHasChanges(true);
  }, []);

  const togglePrimary = useCallback((memberId: string, role: ChapterRole) => {
    setAssignments((prev) =>
      prev.map((a) => {
        if (a.role !== role) return a;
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
        memberId: a.memberId,
        role: a.role,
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

  if (loadingDesignations || loadingMembers) {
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

      {/* Role groups */}
      {ROLE_GROUPS.map((group) => (
        <Card key={group.key}>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">{group.label}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {group.roles.map((role) => (
              <RoleSection
                key={role}
                role={role}
                assignments={getAssignmentsForRole(role)}
                members={members}
                onAdd={addMemberToRole}
                onRemove={removeMemberFromRole}
                onTogglePrimary={togglePrimary}
              />
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

interface RoleSectionProps {
  role: ChapterRole;
  assignments: RoleAssignment[];
  members: { id: string; name: string; company: string }[];
  onAdd: (role: ChapterRole, memberId: string) => void;
  onRemove: (memberId: string, role: ChapterRole) => void;
  onTogglePrimary: (memberId: string, role: ChapterRole) => void;
}

function RoleSection({ role, assignments, members, onAdd, onRemove, onTogglePrimary }: RoleSectionProps) {
  const config = ROLE_CONFIG[role];
  const [addingMember, setAddingMember] = useState(false);
  const assignedIds = new Set(assignments.map((a) => a.memberId));
  const availableMembers = members.filter((m) => !assignedIds.has(m.id));

  const canAdd = config.allowMultiple || assignments.length === 0;

  return (
    <div className="border rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="font-medium text-sm text-foreground">{config.label}</h3>
          <p className="text-xs text-muted-foreground">{config.description}</p>
        </div>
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

      {/* Assigned members */}
      {assignments.length === 0 && !addingMember && (
        <p className="text-xs text-muted-foreground italic">No one assigned</p>
      )}

      <div className="space-y-2">
        {assignments.map((a) => (
          <div
            key={a.memberId}
            className={cn(
              "flex items-center justify-between px-3 py-2 rounded-md text-sm",
              "bg-muted/50 border border-transparent",
              a.isPrimary && "border-primary/30 bg-primary/5"
            )}
          >
            <div className="flex items-center gap-2">
              {a.isPrimary && (
                <Star className="h-3.5 w-3.5 text-primary fill-primary" />
              )}
              <span className="font-medium">{a.memberName}</span>
              {a.isPrimary && config.allowMultiple && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">Primary</Badge>
              )}
            </div>
            <div className="flex items-center gap-1">
              {config.allowMultiple && !a.isPrimary && assignments.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onTogglePrimary(a.memberId, role)}
                  className="h-6 w-6 p-0 text-muted-foreground hover:text-primary"
                  title="Set as primary"
                >
                  <Star className="h-3 w-3" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRemove(a.memberId, role)}
                className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          </div>
        ))}

        {/* Add member — searchable dropdown */}
        {addingMember && (
          <MemberSearchSelect
            members={availableMembers}
            onSelect={(memberId) => {
              onAdd(role, memberId);
              setAddingMember(false);
            }}
            onCancel={() => setAddingMember(false)}
          />
        )}
      </div>
    </div>
  );
}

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
    // Auto-focus the search input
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
