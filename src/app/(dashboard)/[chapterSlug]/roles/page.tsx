"use client";

import { useState, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useChapterContext } from "@/contexts/ChapterContext";
import {
  useLTUsers,
  useCreateLTUser,
  useUpdateLTUser,
  useResetLTPassword,
  useDeleteLTUser,
  type LTUser,
} from "@/hooks/useLTUsers";
import { useRoleDefinitions, type RoleDefinition } from "@/hooks/useRoleDefinitions";
import { useMembers } from "@/hooks/useMembers";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertCircle,
  Award,
  Check,
  ChevronDown,
  ClipboardCheck,
  Copy,
  FileText,
  Key,
  Loader2,
  MonitorPlay,
  MoreVertical,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { AVAILABLE_PAGES, ROLE_PAGE_PRESETS } from "@/components/roles/role-page-options";
import { BulkSlideLinkDialog } from "@/components/roles/BulkSlideLinkDialog";
import { actorCacheScope } from "@/lib/authorization/cache-scope";
import { accountAssignmentSaveRows } from "@/components/roles/assignment-retention";
import { ProfileReviewPermissionCard } from "@/components/roles/ProfileReviewPermissionCard";
import { normalizeAllowedPage, normalizeAllowedPagesForSave, normalizeChapterAllowedPages } from "@/lib/roles/allowed-pages";

export default function RolesPage() {
  const { data: session } = useSession(); const { selectedChapterId } = useChapterContext();
  return <RolesPageInner key={actorCacheScope(session?.user, selectedChapterId)} />;
}
function RolesPageInner() {
  const { data: session } = useSession();
  const { selectedChapterId: chapterId, selectedChapter } = useChapterContext();

  const isOperator =
    session?.user?.role === "SUPER_ADMIN" ||
    (session?.user?.role === "CHAPTER_ADMIN" && session?.user?.chapterId === chapterId);

  const { data: usersData, isLoading: loadingUsers } = useLTUsers(chapterId);
  const { data: rolesData, isLoading: loadingRoles } = useRoleDefinitions(chapterId, {
    includeInactive: true,
  });
  const { data: membersData, isLoading: loadingMembers } = useMembers(chapterId, {
    status: "ACTIVE",
    limit: 100,
  });

  const createLTUser = useCreateLTUser(chapterId);
  const updateLTUser = useUpdateLTUser(chapterId);
  const resetPassword = useResetLTPassword(chapterId);
  const deleteLTUser = useDeleteLTUser(chapterId);

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [customPassword, setCustomPassword] = useState("");
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [selectedAllowedPages, setSelectedAllowedPages] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [dialogRoleTitle, setDialogRoleTitle] = useState("Create Leadership Team Account");

  const [editingUser, setEditingUser] = useState<LTUser | null>(null);
  const [editRoleIds, setEditRoleIds] = useState<string[]>([]);
  const [editAllowedPages, setEditAllowedPages] = useState<string[]>([]);

  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    tempPassword?: string;
    name: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const [deletingUser, setDeletingUser] = useState<LTUser | null>(null);

  const ltUsers = useMemo(() => usersData?.data ?? [], [usersData]);
  const allRoleDefinitions = useMemo(() => rolesData?.data ?? [], [rolesData]);
  const roleDefinitions = useMemo(() => allRoleDefinitions.filter((role) => role.isActive), [allRoleDefinitions]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const activeMembers = useMemo(() => membersData?.data ?? [], [membersData]);

  const presRole = useMemo(
    () =>
      roleDefinitions.find(
        (r) => r.slug.toLowerCase() === "president" || r.slug.includes("president"),
      ),
    [roleDefinitions],
  );
  const vpRole = useMemo(
    () =>
      roleDefinitions.find(
        (r) =>
          r.slug.toLowerCase() === "vice-president" ||
          r.slug.toLowerCase() === "vp" ||
          r.slug.includes("vp"),
      ),
    [roleDefinitions],
  );
  const showrunnerRole = useMemo(
    () =>
      roleDefinitions.find(
        (r) => r.slug.toLowerCase() === "showrunner" || r.slug.includes("showrunner"),
      ),
    [roleDefinitions],
  );
  const secretaryRole = useMemo(
    () =>
      roleDefinitions.find(
        (r) =>
          r.slug.toLowerCase() === "secretary" ||
          r.slug.toLowerCase() === "secretary-treasurer" ||
          r.slug.includes("secretary"),
      ),
    [roleDefinitions],
  );

  // Find users holding specific roles
  const presidentUser = useMemo(
    () => ltUsers.find((u) => u.member?.designations.some((d) => d.slug === "president")),
    [ltUsers],
  );
  const vpUser = useMemo(
    () =>
      ltUsers.find((u) =>
        u.member?.designations.some((d) => d.slug === "vice-president" || d.slug === "vp"),
      ),
    [ltUsers],
  );
  const showrunnerUser = useMemo(
    () => ltUsers.find((u) => u.member?.designations.some((d) => d.slug === "showrunner")),
    [ltUsers],
  );
  const secretaryUser = useMemo(
    () =>
      ltUsers.find((u) =>
        u.member?.designations.some(
          (d) => d.slug === "secretary-treasurer" || d.slug === "secretary",
        ),
      ),
    [ltUsers],
  );

  // Filter out members who already have an LT account
  const availableMembers = useMemo(() => {
    const existingMemberIds = new Set(
      ltUsers.map((u) => u.memberId).filter(Boolean),
    );
    return activeMembers.filter((m) => !existingMemberIds.has(m.id));
  }, [activeMembers, ltUsers]);

  const filteredMembers = useMemo(() => {
    if (!memberSearch.trim()) return availableMembers;
    const query = memberSearch.toLowerCase();
    return availableMembers.filter(
      (m) =>
        m.firstName.toLowerCase().includes(query) ||
        m.lastName.toLowerCase().includes(query) ||
        m.company.toLowerCase().includes(query),
    );
  }, [availableMembers, memberSearch]);

  const applyPreset = (presetPages: string[], isEdit = false) => {
    if (isEdit) {
      setEditAllowedPages(presetPages);
    } else {
      setSelectedAllowedPages(presetPages);
    }
  };

  const toggleAllowedPage = (pagePath: string, isEdit = false) => {
    if (isEdit) {
      setEditAllowedPages((prev) =>
        prev.includes(pagePath) ? prev.filter((p) => p !== pagePath) : [...prev, pagePath]
      );
    } else {
      setSelectedAllowedPages((prev) =>
        prev.includes(pagePath) ? prev.filter((p) => p !== pagePath) : [...prev, pagePath]
      );
    }
  };

  const openQuickCreate = (targetRole?: RoleDefinition, defaultTitle?: string) => {
    setSelectedMemberId("");
    setEmail("");
    setPhone("");
    setCustomPassword("");
    setDialogRoleTitle(defaultTitle || "Create Leadership Team Account");
    if (targetRole) {
      setSelectedRoleIds([targetRole.id]);
      const roleSlug = targetRole.slug.toLowerCase();
      const preset = ROLE_PAGE_PRESETS[roleSlug] || ["/attendance", "/traffic-lights"];
      setSelectedAllowedPages(preset);
    } else {
      setSelectedRoleIds([]);
      setSelectedAllowedPages([]);
    }
    setCreateDialogOpen(true);
  };

  const openCreateForMember = (member: (typeof activeMembers)[0]) => {
    setSelectedMemberId(member.id);
    setEmail(member.email || "");
    setPhone(member.phone || "");
    setCustomPassword("");
    setDialogRoleTitle(`Create Account for ${member.firstName} ${member.lastName}`);

    const existingRoles = member.designations?.map((d) => d.roleDefinitionId) || [];
    setSelectedRoleIds(existingRoles.length > 0 ? existingRoles : []);

    let initialPages: string[] = [];
    if (member.designations && member.designations.length > 0) {
      for (const d of member.designations) {
        const rDef = roleDefinitions.find((r) => r.id === d.roleDefinitionId);
        if (rDef && ROLE_PAGE_PRESETS[rDef.slug.toLowerCase()]) {
          initialPages = ROLE_PAGE_PRESETS[rDef.slug.toLowerCase()];
          break;
        }
      }
    }
    setSelectedAllowedPages(initialPages.length > 0 ? initialPages : ROLE_PAGE_PRESETS.vp);
    setCreateDialogOpen(true);
  };

  const handleMemberSelect = (memberId: string) => {
    setSelectedMemberId(memberId);
    const member = activeMembers.find((m) => m.id === memberId);
    if (member) {
      setEmail(member.email || "");
      setPhone(member.phone || "");
      if (selectedRoleIds.length === 0) {
        const existingRoles = member.designations?.map((d) => d.roleDefinitionId) || [];
        setSelectedRoleIds(existingRoles.length > 0 ? existingRoles : []);
        for (const d of (member.designations || [])) {
          const rDef = roleDefinitions.find((r) => r.id === d.roleDefinitionId);
          if (rDef && ROLE_PAGE_PRESETS[rDef.slug.toLowerCase()]) {
            setSelectedAllowedPages(ROLE_PAGE_PRESETS[rDef.slug.toLowerCase()]);
            break;
          }
        }
      }
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMemberId) {
      toast.error("Please select a member");
      return;
    }
    if (!email.trim()) {
      toast.error("Email is required");
      return;
    }
    if (selectedRoleIds.length === 0) {
      toast.error("Please assign at least one role designation");
      return;
    }

    try {
      const result = await createLTUser.mutateAsync({
        memberId: selectedMemberId,
        email: email.trim(),
        password: customPassword.trim() || undefined,
        phone: phone.trim() || undefined,
        roleDefinitionIds: selectedRoleIds,
        allowedPages: selectedAllowedPages,
      });

      const member = activeMembers.find((m) => m.id === selectedMemberId);
      setCreateDialogOpen(false);
      setSelectedMemberId("");
      setEmail("");
      setPhone("");
      setCustomPassword("");
      setSelectedRoleIds([]);
      setSelectedAllowedPages([]);

      setCreatedCredentials({
        email: result.data.email || email,
        tempPassword: result.tempPassword,
        name: member ? `${member.firstName} ${member.lastName}` : "LT Member",
      });

      toast.success("Leadership Team account created successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create account");
    }
  };

  const handleEditOpen = (user: LTUser) => {
    setEditingUser(user);
    const currentRoles =
      user.member?.designations.map((d) => d.roleDefinitionId) || [];
    setEditRoleIds([...new Set(currentRoles)]);
    setEditAllowedPages(normalizeAllowedPagesForSave(user.allowedPages ?? []));
  };

  const handleEditSubmit = async () => {
    if (!editingUser) return;
    if (editRoleIds.length === 0) {
      toast.error("Please assign at least one role designation");
      return;
    }

    try {
      await updateLTUser.mutateAsync({
        userId: editingUser.id,
        input: {
          assignments: accountAssignmentSaveRows(editingUser.member?.designations.map((row) => ({ id: row.id, roleDefinitionId: row.roleDefinitionId, title: row.title ?? null, isPrimary: row.isPrimary, order: row.order })) ?? [], editRoleIds, new Set(allRoleDefinitions.filter((role) => !role.isActive).map((role) => role.id))),
          allowedPages: normalizeAllowedPagesForSave(editAllowedPages),
        },
      });
      setEditingUser(null);
      toast.success("Role designations & page rights updated successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update roles");
    }
  };

  const handleToggleStatus = async (user: LTUser) => {
    const newStatus = user.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      await updateLTUser.mutateAsync({
        userId: user.id,
        input: { status: newStatus },
      });
      toast.success(
        `Account ${newStatus === "ACTIVE" ? "activated" : "deactivated"} successfully`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const handleResetPassword = async (user: LTUser) => {
    try {
      const result = await resetPassword.mutateAsync({ userId: user.id });
      setCreatedCredentials({
        email: user.email,
        tempPassword: result.tempPassword,
        name: user.member?.name || `${user.firstName} ${user.lastName}`,
      });
      toast.success("Password reset successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reset password");
    }
  };

  const handleDeleteSubmit = async () => {
    if (!deletingUser) return;
    try {
      await deleteLTUser.mutateAsync(deletingUser.id);
      setDeletingUser(null);
      toast.success("Login account removed successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove account");
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to manage LT roles.</p>
      </div>
    );
  }

  if (!isOperator) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <ShieldCheck className="h-12 w-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">Access Restricted</h2>
        <p className="text-muted-foreground">
          Only Chapter Admins can manage Leadership Team accounts and logins.
        </p>
      </div>
    );
  }

  if (loadingUsers || loadingRoles || loadingMembers) {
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
            <ShieldCheck className="h-6 w-6 text-primary" />
            Roles & Logins
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Create individual email & password accounts for President, Vice President, Showrunner, Secretary, and other Leadership Team members.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick Create Dropdown for specific roles */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                Create Role Account
                <ChevronDown className="h-4 w-4 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => openQuickCreate(presRole, "Create President Account")}>
                <Award className="h-4 w-4 mr-2 text-primary" />
                Create President
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openQuickCreate(vpRole, "Create Vice President Account")}>
                <FileText className="h-4 w-4 mr-2 text-blue-500" />
                Create Vice President (VP)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openQuickCreate(showrunnerRole, "Create Showrunner Account")}>
                <MonitorPlay className="h-4 w-4 mr-2 text-purple-500" />
                Create Showrunner
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openQuickCreate(secretaryRole, "Create Secretary-Treasurer Account")}>
                <ClipboardCheck className="h-4 w-4 mr-2 text-amber-500" />
                Create Secretary-Treasurer
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => openQuickCreate(undefined, "Create Leadership Team Account")}>
                <UserPlus className="h-4 w-4 mr-2" />
                Create Other LT / Multi-Role
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Role Cards: President, VP, Showrunner, Secretary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* President Card */}
        <Card className="border-t-4 border-t-primary">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Award className="h-4 w-4 text-primary" />
                President
              </span>
              {presidentUser ? (
                <Badge variant="default" className="text-[10px] px-1.5 py-0">Active Login</Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Not Created</Badge>
              )}
            </div>
            <CardTitle className="text-base font-semibold mt-1">
              {presidentUser?.member?.name || "No President Account"}
            </CardTitle>
            <CardDescription className="text-xs truncate">
              {presidentUser ? presidentUser.email : "Dashboard, scripts & meeting completion"}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {presidentUser ? (
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
                <span>Status: {presidentUser.status}</span>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => handleEditOpen(presidentUser)}>
                  Manage
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="w-full mt-2 text-xs gap-1.5 h-8"
                onClick={() => openQuickCreate(presRole, "Create President Account")}
              >
                <Plus className="h-3.5 w-3.5" />
                Create President Login
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Vice President Card */}
        <Card className="border-t-4 border-t-blue-500">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-blue-500" />
                Vice President
              </span>
              {vpUser ? (
                <Badge variant="default" className="text-[10px] px-1.5 py-0">Active Login</Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Not Created</Badge>
              )}
            </div>
            <CardTitle className="text-base font-semibold mt-1">
              {vpUser?.member?.name || "No VP Account"}
            </CardTitle>
            <CardDescription className="text-xs truncate">
              {vpUser ? vpUser.email : "Profile reviews & attendance"}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {vpUser ? (
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
                <span>Status: {vpUser.status}</span>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => handleEditOpen(vpUser)}>
                  Manage
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="w-full mt-2 text-xs gap-1.5 h-8"
                onClick={() => openQuickCreate(vpRole, "Create Vice President Account")}
              >
                <Plus className="h-3.5 w-3.5" />
                Create VP Login
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Showrunner Card */}
        <Card className="border-t-4 border-t-purple-500">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                <MonitorPlay className="h-4 w-4 text-purple-500" />
                Showrunner
              </span>
              {showrunnerUser ? (
                <Badge variant="default" className="text-[10px] px-1.5 py-0">Active Login</Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Not Created</Badge>
              )}
            </div>
            <CardTitle className="text-base font-semibold mt-1">
              {showrunnerUser?.member?.name || "No Showrunner"}
            </CardTitle>
            <CardDescription className="text-xs truncate">
              {showrunnerUser ? showrunnerUser.email : "PPT builder & meeting decks"}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {showrunnerUser ? (
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
                <span>Status: {showrunnerUser.status}</span>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => handleEditOpen(showrunnerUser)}>
                  Manage
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="w-full mt-2 text-xs gap-1.5 h-8"
                onClick={() => openQuickCreate(showrunnerRole, "Create Showrunner Account")}
              >
                <Plus className="h-3.5 w-3.5" />
                Create Showrunner Login
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Secretary-Treasurer Card */}
        <Card className="border-t-4 border-t-amber-500">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                <ClipboardCheck className="h-4 w-4 text-amber-500" />
                Secretary-Treasurer
              </span>
              {secretaryUser ? (
                <Badge variant="default" className="text-[10px] px-1.5 py-0">Active Login</Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Not Created</Badge>
              )}
            </div>
            <CardTitle className="text-base font-semibold mt-1">
              {secretaryUser?.member?.name || "No Secretary"}
            </CardTitle>
            <CardDescription className="text-xs truncate">
              {secretaryUser ? secretaryUser.email : "Reports & chapter records"}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {secretaryUser ? (
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
                <span>Status: {secretaryUser.status}</span>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => handleEditOpen(secretaryUser)}>
                  Manage
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="w-full mt-2 text-xs gap-1.5 h-8"
                onClick={() => openQuickCreate(secretaryRole, "Create Secretary-Treasurer Account")}
              >
                <Plus className="h-3.5 w-3.5" />
                Create Secretary Login
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      <ProfileReviewPermissionCard />

      {/* Explainer / Guide banner */}
      <div className="bg-muted/40 border rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-muted-foreground">
        <div>
          <strong className="text-foreground">How Role Logins Work:</strong> Leadership Team members (President, VP, Showrunner, Secretary, etc.) log in at <code className="bg-background px-1.5 py-0.5 rounded text-foreground font-mono">/login</code> with individual email + passwords. Normal chapter members do not require a login and use secure OTP/token links via <Link href="/members" className="text-primary underline font-medium">Members</Link>.
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => openQuickCreate(undefined, "Create Leadership Team Account")}
          className="shrink-0 gap-1.5 text-xs h-8"
        >
          <Plus className="h-3.5 w-3.5" />
          + Create Any LT Account
        </Button>
      </div>

      <Button variant="outline" onClick={() => setBulkOpen(true)}>Link roles to slides</Button>
      <BulkSlideLinkDialog chapterId={chapterId} actorUserId={session?.user?.id ?? null} permissionRevision={session?.user?.permissionRevision} chapterName={selectedChapter?.name ?? `Selected chapter (${chapterId})`} open={bulkOpen} onOpenChange={setBulkOpen} />
      {/* Main Tabs: Leadership Team Logins vs Available Chapter Roster */}
      <Tabs defaultValue="logins" className="space-y-4">
        <TabsList className="bg-muted/60 p-1">
          <TabsTrigger value="logins" className="gap-2 text-xs">
            <Users className="h-4 w-4" />
            Active LT Logins ({ltUsers.length})
          </TabsTrigger>
          <TabsTrigger value="roster" className="gap-2 text-xs">
            <UserPlus className="h-4 w-4" />
            Chapter Roster & Quick Enable ({availableMembers.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Active LT Accounts Table */}
        <TabsContent value="logins">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Leadership Team User Accounts ({ltUsers.length})
              </CardTitle>
              <CardDescription>
                Each person logs in with their individual email and password, receiving access granted by their active designations.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {ltUsers.length === 0 ? (
                <div className="text-center py-12 border border-dashed rounded-lg">
                  <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
                  <h3 className="text-base font-semibold">No LT Accounts Created Yet</h3>
                  <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                    Create individual logins for your chapter&apos;s President, Vice President, Showrunner, and Secretary to give them role-based access.
                  </p>
                  <Button
                    onClick={() => openQuickCreate(presRole, "Create President Account")}
                    variant="outline"
                    className="mt-4 gap-2"
                  >
                    <Plus className="h-4 w-4" />
                    Create First Account (President)
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs uppercase bg-muted/50 text-muted-foreground border-b">
                      <tr>
                        <th className="px-4 py-3">Member & Company</th>
                        <th className="px-4 py-3">Login Email</th>
                        <th className="px-4 py-3">Assigned Designation(s)</th>
                        <th className="px-4 py-3">Page Access (Rights)</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Last Login</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {ltUsers.map((user) => {
                        const designations = user.member?.designations || [];
                        const pages = user.allowedPages || [];
                        return (
                          <tr key={user.id} className="hover:bg-muted/30 transition-colors">
                            <td className="px-4 py-3">
                              <div className="font-medium text-foreground">
                                {user.member?.name || `${user.firstName} ${user.lastName}`}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {user.member?.company || "No company"} • {user.member?.category || "General"}
                              </div>
                            </td>

                            <td className="px-4 py-3 font-mono text-xs">
                              {user.email}
                            </td>

                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {designations.length === 0 ? (
                                  <span className="text-xs text-muted-foreground italic">No roles assigned</span>
                                ) : (
                                  designations.map((d) => (
                                    <Badge
                                      key={d.id}
                                      variant="secondary"
                                      className="text-xs px-2 py-0.5"
                                    >
                                      {d.name}
                                    </Badge>
                                  ))
                                )}
                              </div>
                            </td>

                            <td className="px-4 py-3">
                              {pages.length > 0 ? (
                                <div className="flex flex-wrap gap-1 items-center max-w-xs">
                                  {pages.slice(0, 3).map((p) => {
                                    const pageDef = AVAILABLE_PAGES.find((ap) => ap.path === p);
                                    return (
                                      <Badge
                                        key={p}
                                        variant="outline"
                                        className="text-[11px] px-1.5 py-0 bg-primary/5 text-primary border-primary/30"
                                      >
                                        {pageDef?.name || p.replace("/", "")}
                                      </Badge>
                                    );
                                  })}
                                  {pages.length > 3 && (
                                    <Badge
                                      variant="secondary"
                                      className="text-[10px] px-1.5 py-0"
                                      title={pages
                                        .map((p) => AVAILABLE_PAGES.find((ap) => ap.path === p)?.name || p)
                                        .join(", ")}
                                    >
                                      +{pages.length - 3} more
                                    </Badge>
                                  )}
                                </div>
                              ) : (
                                <Badge variant="outline" className="text-[11px] text-muted-foreground font-normal">
                                  All designated pages
                                </Badge>
                              )}
                            </td>

                            <td className="px-4 py-3">
                              <Badge
                                variant={user.status === "ACTIVE" ? "default" : "destructive"}
                                className="text-xs"
                              >
                                {user.status}
                              </Badge>
                            </td>

                            <td className="px-4 py-3 text-xs text-muted-foreground">
                              {user.lastLoginAt
                                ? new Date(user.lastLoginAt).toLocaleDateString()
                                : "Never"}
                            </td>

                            <td className="px-4 py-3 text-right">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem onClick={() => handleEditOpen(user)}>
                                    <ShieldCheck className="h-4 w-4 mr-2 text-primary" />
                                    Edit Roles & Page Rights
                                  </DropdownMenuItem>

                                  <DropdownMenuItem onClick={() => handleResetPassword(user)}>
                                    <Key className="h-4 w-4 mr-2" />
                                    Reset Password
                                  </DropdownMenuItem>

                                  <DropdownMenuItem onClick={() => handleToggleStatus(user)}>
                                    {user.status === "ACTIVE" ? (
                                      <>
                                        <UserX className="h-4 w-4 mr-2 text-status-warning-text" />
                                        Deactivate Login
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck className="h-4 w-4 mr-2 text-status-success-text" />
                                        Activate Login
                                      </>
                                    )}
                                  </DropdownMenuItem>

                                  <DropdownMenuSeparator />

                                  <DropdownMenuItem
                                    onClick={() => setDeletingUser(user)}
                                    className="text-destructive focus:text-destructive"
                                  >
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    Delete Account
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Available Chapter Roster Members */}
        <TabsContent value="roster">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-primary" />
                    Chapter Members Without Login ({availableMembers.length})
                  </CardTitle>
                  <CardDescription>
                    Enable login access for any member by clicking &quot;Enable Login&quot;.
                  </CardDescription>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search member..."
                    className="pl-8 text-xs h-9"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {filteredMembers.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-xs">
                  No unassigned roster members found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs uppercase bg-muted/50 text-muted-foreground border-b">
                      <tr>
                        <th className="px-4 py-3">Member</th>
                        <th className="px-4 py-3">Company & Category</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Current Designations</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filteredMembers.map((member) => (
                        <tr key={member.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3 font-medium text-foreground">
                            {member.firstName} {member.lastName}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {member.company} • {member.category}
                          </td>
                          <td className="px-4 py-3 text-xs font-mono">
                            {member.email || "No email"}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {member.designations && member.designations.length > 0 ? (
                                member.designations.map((d, i) => {
                                  const rDef = roleDefinitions.find(
                                    (r) => r.id === d.roleDefinitionId,
                                  );
                                  return (
                                    <Badge key={i} variant="outline" className="text-[10px]">
                                      {rDef?.name || "Role"}
                                    </Badge>
                                  );
                                })
                              ) : (
                                <span className="text-xs text-muted-foreground italic">Member</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1.5 text-xs"
                              onClick={() => openCreateForMember(member)}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Enable Login
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create Account Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{dialogRoleTitle}</DialogTitle>
            <DialogDescription>
              Assign login credentials to an active chapter member with specific role and page access rights.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Select Chapter Member</Label>
              <Select value={selectedMemberId} onValueChange={handleMemberSelect}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a member..." />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {availableMembers.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.firstName} {m.lastName} — {m.company} ({m.category})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="login-email">Login Email</Label>
                <Input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="member@example.com"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number (Optional)</Label>
                <Input
                  id="phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="custom-password">Initial Password (Optional)</Label>
              <Input
                id="custom-password"
                type="text"
                value={customPassword}
                onChange={(e) => setCustomPassword(e.target.value)}
                placeholder="Leave blank to auto-generate secure password"
              />
              <p className="text-xs text-muted-foreground">
                If left blank, the system generates a secure random password shown on confirmation.
              </p>
            </div>

            {/* Role Designation Selection */}
            <div className="space-y-2 pt-2 border-t">
              <Label className="font-semibold">Assign Role Designation(s)</Label>
              <p className="text-xs text-muted-foreground mb-2">
                Select one or more designations. (e.g. Vice President, Showrunner, Secretary).
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-1 border rounded-md">
                {roleDefinitions.length === 0 ? (
                  <div className="col-span-2 text-xs text-muted-foreground p-3 text-center">
                    Loading chapter designations...
                  </div>
                ) : (
                  roleDefinitions.map((role) => {
                    const isChecked = selectedRoleIds.includes(role.id);
                    return (
                      <label
                        key={role.id}
                        className="flex items-center gap-2 p-2 rounded hover:bg-muted/50 cursor-pointer text-xs"
                      >
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setSelectedRoleIds((prev) => [...prev, role.id]);
                              const roleSlug = role.slug.toLowerCase();
                              if (ROLE_PAGE_PRESETS[roleSlug] && selectedAllowedPages.length === 0) {
                                setSelectedAllowedPages(ROLE_PAGE_PRESETS[roleSlug]);
                              }
                            } else {
                              setSelectedRoleIds((prev) =>
                                prev.filter((id) => id !== role.id),
                              );
                            }
                          }}
                        />
                        <span className="font-medium">{role.name}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            {/* Page Access Rights Checklist */}
            <div className="space-y-3 pt-3 border-t">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <Label className="font-semibold text-sm flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Allowed Pages (Tick Rights)
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Tick which pages this login can access. The user will only see these pages in navigation.
                  </p>
                </div>
                <Badge variant="secondary" className="text-xs self-start sm:self-auto font-medium">
                  {selectedAllowedPages.length} of {AVAILABLE_PAGES.length} pages ticked
                </Badge>
              </div>

              {/* Quick Presets Toolbar */}
              <div className="flex flex-wrap items-center gap-1.5 p-2 bg-muted/40 rounded-md border text-xs">
                <span className="text-[11px] font-semibold text-muted-foreground mr-1">Quick Presets:</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => applyPreset(ROLE_PAGE_PRESETS.vp, false)}
                >
                  VP Preset
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => applyPreset(ROLE_PAGE_PRESETS.president, false)}
                >
                  President
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => applyPreset(ROLE_PAGE_PRESETS.showrunner, false)}
                >
                  Showrunner
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => applyPreset(ROLE_PAGE_PRESETS.secretary, false)}
                >
                  Secretary
                </Button>
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => applyPreset(AVAILABLE_PAGES.map((p) => p.path), false)}
                  >
                    Select All
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px] text-destructive hover:text-destructive"
                    onClick={() => applyPreset([], false)}
                  >
                    Clear All
                  </Button>
                </div>
              </div>

              {/* Categorized Checkbox List */}
              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {(["Operations", "Meetings & Presentation", "Analytics & Settings"] as const).map((category) => {
                  const categoryPages = AVAILABLE_PAGES.filter((p) => p.category === category);
                  return (
                    <div key={category} className="space-y-1.5">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground px-1">
                        {category}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {categoryPages.map((page) => {
                          const isChecked = selectedAllowedPages.includes(page.path);
                          return (
                            <label
                              key={page.id}
                              className={cn(
                                "flex items-start gap-2.5 p-2 rounded-md border cursor-pointer transition-colors text-xs",
                                isChecked
                                  ? "bg-primary/5 border-primary/40 text-foreground"
                                  : "hover:bg-muted/40 border-border text-muted-foreground"
                              )}
                            >
                              <Checkbox
                                checked={isChecked}
                                onCheckedChange={() => toggleAllowedPage(page.path, false)}
                                className="mt-0.5"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="font-medium text-foreground flex items-center justify-between gap-1">
                                  <span>{page.name}</span>
                                  <code className="text-[10px] text-muted-foreground font-mono">
                                    {page.path}
                                  </code>
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <DialogFooter className="pt-4 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createLTUser.isPending}>
                {createLTUser.isPending && (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                )}
                Create Account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Designations & Page Rights Dialog */}
      <Dialog open={!!editingUser} onOpenChange={() => setEditingUser(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Roles & Page Rights</DialogTitle>
            <DialogDescription>
              Update assigned designations and dashboard page rights for {editingUser?.member?.name || editingUser?.firstName}.
            </DialogDescription>
          </DialogHeader>

          <fieldset disabled={updateLTUser.isPending} inert={updateLTUser.isPending} className="space-y-4 py-2 min-w-0">
            {editingUser?.allowedPages?.some((page) => normalizeAllowedPage(page) === null) && (
              <div role="status" aria-label="Legacy page rights notice" className="rounded-md border bg-muted/40 p-3 text-sm">
                <p>Unrecognized legacy page rights will be removed when you save: {editingUser.allowedPages.filter((page) => normalizeAllowedPage(page) === null).join(", ")}.</p>
                {normalizeChapterAllowedPages(editAllowedPages).length === 0 && (
                  <p className="mt-1 text-muted-foreground">Chapter access will remain denied until you explicitly select a valid page right.</p>
                )}
              </div>
            )}
            {/* Roles Selection */}
            <div className="space-y-2">
              <Label className="font-semibold text-sm">Assigned Role Designation(s)</Label>
              {editingUser?.member && <div aria-label="Retained inactive account assignments">{editingUser.member.designations.filter((row) => allRoleDefinitions.some((role) => role.id === row.roleDefinitionId && !role.isActive)).map((row) => <p key={row.id} className="text-sm text-muted-foreground">{row.name}{row.title ? `: ${row.title}` : ""}{row.isPrimary ? " (primary)" : ""} — inactive assignment retained read-only (order {row.order})</p>)}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-1 border rounded-md">
                {roleDefinitions.map((role) => {
                  const isChecked = editRoleIds.includes(role.id);
                  return (
                    <label
                      key={role.id}
                      className="flex items-center gap-2 p-2 rounded hover:bg-muted/50 cursor-pointer text-xs"
                    >
                      <Checkbox
                        checked={isChecked}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setEditRoleIds((prev) => [...prev, role.id]);
                            const roleSlug = role.slug.toLowerCase();
                            if (ROLE_PAGE_PRESETS[roleSlug] && editAllowedPages.length === 0) {
                              setEditAllowedPages(ROLE_PAGE_PRESETS[roleSlug]);
                            }
                          } else {
                            setEditRoleIds((prev) =>
                              prev.filter((id) => id !== role.id),
                            );
                          }
                        }}
                      />
                      <span className="font-medium">{role.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Allowed Pages Selection */}
            <div className="space-y-3 pt-3 border-t">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <Label className="font-semibold text-sm flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Allowed Pages (Tick Rights)
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Tick which pages this login can access. The user will be restricted to ticked pages.
                  </p>
                </div>
                <Badge variant="secondary" className="text-xs self-start sm:self-auto font-medium">
                  {editAllowedPages.length} of {AVAILABLE_PAGES.length} pages ticked
                </Badge>
              </div>

              {/* Quick Presets Toolbar */}
              <div className="flex flex-wrap items-center gap-1.5 p-2 bg-muted/40 rounded-md border text-xs">
                <span className="text-[11px] font-semibold text-muted-foreground mr-1">Quick Presets:</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => applyPreset(ROLE_PAGE_PRESETS.vp, true)}
                >
                  VP Preset
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => applyPreset(ROLE_PAGE_PRESETS.president, true)}
                >
                  President
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => applyPreset(ROLE_PAGE_PRESETS.showrunner, true)}
                >
                  Showrunner
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => applyPreset(ROLE_PAGE_PRESETS.secretary, true)}
                >
                  Secretary
                </Button>
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => applyPreset(AVAILABLE_PAGES.map((p) => p.path), true)}
                  >
                    Select All
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px] text-destructive hover:text-destructive"
                    onClick={() => applyPreset([], true)}
                  >
                    Clear All
                  </Button>
                </div>
              </div>

              {/* Categorized Checkbox List */}
              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {(["Operations", "Meetings & Presentation", "Analytics & Settings"] as const).map((category) => {
                  const categoryPages = AVAILABLE_PAGES.filter((p) => p.category === category);
                  return (
                    <div key={category} className="space-y-1.5">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground px-1">
                        {category}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {categoryPages.map((page) => {
                          const isChecked = editAllowedPages.includes(page.path);
                          return (
                            <label
                              key={page.id}
                              className={cn(
                                "flex items-start gap-2.5 p-2 rounded-md border cursor-pointer transition-colors text-xs",
                                isChecked
                                  ? "bg-primary/5 border-primary/40 text-foreground"
                                  : "hover:bg-muted/40 border-border text-muted-foreground"
                              )}
                            >
                              <Checkbox
                                checked={isChecked}
                                onCheckedChange={() => toggleAllowedPage(page.path, true)}
                                className="mt-0.5"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="font-medium text-foreground flex items-center justify-between gap-1">
                                  <span>{page.name}</span>
                                  <code className="text-[10px] text-muted-foreground font-mono">
                                    {page.path}
                                  </code>
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </fieldset>

          <DialogFooter className="pt-4 border-t">
            <Button variant="outline" onClick={() => setEditingUser(null)}>
              Cancel
            </Button>
            <Button onClick={handleEditSubmit} disabled={updateLTUser.isPending}>
              {updateLTUser.isPending && (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              )}
              Save Roles & Rights
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Created / Reset Password Confirmation Dialog */}
      <Dialog
        open={!!createdCredentials}
        onOpenChange={() => setCreatedCredentials(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="h-5 w-5 text-primary" />
              Account Credentials
            </DialogTitle>
            <DialogDescription>
              Share these login details with {createdCredentials?.name}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-3 bg-muted/40 p-4 rounded-lg border">
            <div>
              <Label className="text-xs text-muted-foreground uppercase">Login URL</Label>
              <div className="font-mono text-sm mt-0.5">{typeof window !== "undefined" ? window.location.origin : ""}/login</div>
            </div>

            <div>
              <Label className="text-xs text-muted-foreground uppercase">Email</Label>
              <div className="font-mono text-sm font-semibold mt-0.5">{createdCredentials?.email}</div>
            </div>

            {createdCredentials?.tempPassword && (
              <div>
                <Label className="text-xs text-muted-foreground uppercase">Temporary Password</Label>
                <div className="flex items-center justify-between bg-background p-2 rounded border mt-0.5">
                  <span className="font-mono text-base font-bold tracking-wider text-primary">
                    {createdCredentials.tempPassword}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => copyToClipboard(createdCredentials.tempPassword!)}
                    className="h-8 gap-1"
                  >
                    {copied ? <Check className="h-4 w-4 text-status-success-text" /> : <Copy className="h-4 w-4" />}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button onClick={() => setCreatedCredentials(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deletingUser} onOpenChange={() => setDeletingUser(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Login Account</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete the login account for{" "}
              <strong>{deletingUser?.member?.name || deletingUser?.firstName}</strong>?
              The member profile and historical data will remain intact, but they will no longer be able to log in.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingUser(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteSubmit}
              disabled={deleteLTUser.isPending}
            >
              {deleteLTUser.isPending && (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              )}
              Delete Account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
