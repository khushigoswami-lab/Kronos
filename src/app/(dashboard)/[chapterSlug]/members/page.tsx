"use client";

import { useContext, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useMembers, useMemberRemoval, type Member } from "@/hooks/useMembers";
import { SessionContext } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { Search, Eye, Loader2, AlertCircle, Link2 } from "lucide-react";
import { MemberConnectionsDialog } from "@/components/members/MemberConnectionsDialog";
import { AddMemberDialog } from "@/components/members/AddMemberDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

function BniNameReview({ chapterId, actorScope }: { chapterId: string; actorScope: string }) {
  const review = useQuery({
    queryKey: ["member-bni-review", chapterId, actorScope],
    queryFn: async () => {
      const response = await fetch(`/api/chapters/${chapterId}/members?bniReview=1`);
      if (!response.ok) throw new Error("BNI name review could not be loaded.");
      return response.json() as Promise<{
        review?: { name: string; candidates: string[] }[];
        spellingHints?: { name: string; memberId: string; candidates: string[] }[];
      }>;
    },
  });
  if (review.error) return <p role="alert" className="mb-4 text-sm text-destructive">
    BNI name review could not be loaded. <Button variant="link" onClick={() => void review.refetch()}>Retry</Button>
  </p>;
  const unresolved = review.data?.review ?? [];
  const spellingHints = review.data?.spellingHints ?? [];
  if (!unresolved.length && !spellingHints.length) return null;
  return <>
    {unresolved.length > 0 && <section aria-label="BNI names needing review" className="mb-4 rounded-lg border bg-card p-4 space-y-2">
      <h2 className="font-semibold">BNI names needing review</h2>
      <p className="text-sm text-muted-foreground">These report names have no unique exact match. Review the spelling before the next import.</p>
      <ul className="space-y-2 text-sm">
        {unresolved.map(entry => <li key={entry.name}>
          <span className="font-medium">{entry.name}</span>
          {entry.candidates.length > 0 && <span className="text-muted-foreground"> — Stored names: {entry.candidates.join(", ")}</span>}
        </li>)}
      </ul>
    </section>}
    {spellingHints.length > 0 && <section aria-label="BNI spelling hints" className="mb-4 rounded-lg border bg-card p-4 space-y-2">
      <h2 className="font-semibold">BNI spelling hints</h2>
      <p className="text-sm text-muted-foreground">Informational only. These report identities were created or reused. Similar stored names are shown for spelling reference; they do not require resolution.</p>
      <ul className="space-y-2 text-sm">
        {spellingHints.map(entry => <li key={`${entry.name}:${entry.memberId}`}>
          <span className="font-medium">{entry.name}</span>
          {entry.candidates.length > 0 && <span className="text-muted-foreground"> — Similar stored names: {entry.candidates.join(", ")}</span>}
        </li>)}
      </ul>
    </section>}
  </>;
}

function MemberRemovalControls({ chapterId, member }: { chapterId: string; member: Member }) {
  const removal = useMemberRemoval();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const trimmedReason = reason.trim();
  const validReason = trimmedReason.length > 0 && trimmedReason.length <= 500;

  const submit = async (action: "remove" | "undo") => {
    if (removal.isPending || (action === "remove" && !validReason)) return;
    setNotice("");
    try {
      await removal.mutateAsync({ chapterId, id: member.id,
        data: action === "remove" ? { action, reason: trimmedReason } : { action } });
      setOpen(false);
      setReason("");
      if (action === "undo") setNotice("Removal undone. The next BNI fetch can reactivate this member.");
    } catch {
      // React Query retains the error for the inline retry message.
    }
  };

  return (
    <div className="text-left">
      <Button variant="outline" size="sm" disabled={removal.isPending}
        onClick={() => member.removedByAdminAt ? void submit("undo") : (removal.reset(), setOpen(true))}>
        {removal.isPending ? (member.removedByAdminAt ? "Undoing..." : "Removing...")
          : member.removedByAdminAt ? "Undo" : "Remove from chapter (BNI still lists them)"}
      </Button>
      {notice && <p role="status" className="text-sm text-muted-foreground mt-2">{notice}</p>}
      {!open && removal.error && <p role="alert" className="text-sm text-destructive mt-2">{removal.error.message}</p>}
      <Dialog open={open} onOpenChange={value => { if (!removal.isPending) setOpen(value); }}>
        <DialogContent className={removal.isPending ? "[&>button]:hidden" : undefined}
          onEscapeKeyDown={event => { if (removal.isPending) event.preventDefault(); }}
          onInteractOutside={event => { if (removal.isPending) event.preventDefault(); }}>
          <form onSubmit={event => { event.preventDefault(); void submit("remove"); }}>
            <DialogHeader>
              <DialogTitle>Remove {member.firstName} {member.lastName} from chapter</DialogTitle>
              <DialogDescription>
                BNI still lists them. Keep this member inactive through future fetches. Undo allows the next BNI fetch to reactivate them.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 my-4">
              <Label htmlFor={`removal-reason-${member.id}`}>Reason</Label>
              <Input id={`removal-reason-${member.id}`} value={reason} required maxLength={500}
                disabled={removal.isPending} aria-describedby={`removal-help-${member.id}`}
                onChange={event => setReason(event.target.value)} />
              <p id={`removal-help-${member.id}`} className="text-sm text-muted-foreground">Required. Up to 500 characters.</p>
              {removal.error && <p role="alert" className="text-sm text-destructive">{removal.error.message}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={removal.isPending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={removal.isPending || !validReason}>
                {removal.isPending ? "Removing..." : "Confirm removal"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function MembersPage() {
  const { selectedChapterId: chapterId, isSuperAdmin } = useChapterContext();
  // The member list remains readable without a session provider. Destructive
  // controls fail closed until the provider supplies the current admin session.
  const sessionContext = useContext(SessionContext);
  const session = sessionContext?.data;
  const sessionStatus = sessionContext?.status;
  const canRemove = sessionStatus === "authenticated" && session?.user?.role === "CHAPTER_ADMIN"
    && session.user.chapterId === chapterId;
  const canAdd = sessionStatus === "authenticated" && (canRemove || session?.user?.role === "SUPER_ADMIN");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "ON_LEAVE" | "all">("all");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [connectionsMember, setConnectionsMember] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const { data, isLoading, error } = useMembers(chapterId ?? null, {
    search: search || undefined,
    status: status === "all" ? undefined : status,
    page,
    limit,
  });

  const getStatusBadgeVariant = (memberStatus: string) => {
    switch (memberStatus) {
      case "ACTIVE":
        return "default";
      case "ON_LEAVE":
        return "secondary";
      case "INACTIVE":
        return "outline";
      default:
        return "secondary";
    }
  };

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">
          {isSuperAdmin
            ? "Please select a chapter from the chapter selector to view members."
            : "Your account is not assigned to a chapter. Please contact an administrator."}
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">Members</h1>
        {canAdd && <AddMemberDialog key={chapterId} chapterId={chapterId} />}
      </div>

      {canAdd && data?.data.some(member => "waitingForBni" in member && member.waitingForBni === true) && (
        <p className="mb-4 text-sm text-muted-foreground">
          Waiting members stay available for seating and the deck. A different spelling in BNI needs admin review;
          check the member name and the import history. Only the exact same name links automatically.
        </p>
      )}
      {canAdd && <BniNameReview key={chapterId} chapterId={chapterId}
        actorScope={`${session?.user?.id}:${session?.user?.role}:${session?.user?.permissionRevision}`} />}

      <div className="bg-card rounded-lg shadow border">
        <div className="p-4 border-b flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input
              placeholder="Search members..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-10"
            />
          </div>
          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value as "ACTIVE" | "INACTIVE" | "ON_LEAVE" | "all");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="INACTIVE">Inactive</SelectItem>
              <SelectItem value="ON_LEAVE">On Leave</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        ) : error ? (
          <div className="p-6 text-center text-destructive">
            Failed to load members. Please try again.
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                      No members found
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.data.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell className="font-medium">
                        {member.firstName} {member.lastName}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{member.email}</TableCell>
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(member.status)}>
                          {member.status.replace("_", " ")}
                        </Badge>
                        {"waitingForBni" in member && member.waitingForBni === true && (
                          <Badge variant="secondary" className="ml-2">Waiting for BNI</Badge>
                        )}
                        {member.removedByAdminAt && (
                          <div className="mt-2 text-sm text-muted-foreground">
                            <p>Removed by admin</p>
                            <p className="break-words">{member.removedByAdminReason}</p>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                        {canRemove && (
                          <MemberRemovalControls key={`${chapterId}:${member.id}`} chapterId={chapterId} member={member} />
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="transition-colors duration-150"
                          aria-label={`Connections for ${member.firstName} ${member.lastName}`}
                          onClick={() =>
                            setConnectionsMember({
                              id: member.id,
                              name: `${member.firstName} ${member.lastName}`,
                            })
                          }
                        >
                          <Link2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Link href={`/members/${member.id}`}>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="transition-colors duration-150"
                            aria-label={`View details for ${member.firstName} ${member.lastName}`}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            {data && data.pagination.total > 0 && (
              <div className="p-4 border-t flex flex-col sm:flex-row items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground text-center sm:text-left">
                  Showing {(page - 1) * limit + 1} to{" "}
                  {Math.min(page * limit, data.pagination.total)} of{" "}
                  {data.pagination.total} members
                </p>
                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">Show:</span>
                    <Select
                      value={limit >= data.pagination.total ? "all" : limit.toString()}
                      onValueChange={(value) => {
                        const newLimit = value === "all" ? data.pagination.total : parseInt(value);
                        setLimit(newLimit);
                        setPage(1);
                      }}
                    >
                      <SelectTrigger className="w-20 h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="10">10</SelectItem>
                        <SelectItem value="20">20</SelectItem>
                        <SelectItem value="25">25</SelectItem>
                        <SelectItem value="50">50</SelectItem>
                        <SelectItem value="100">100</SelectItem>
                        <SelectItem value="all">All</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {data.pagination.totalPages > 1 && (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page === 1}
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => p + 1)}
                        disabled={page >= data.pagination.totalPages}
                      >
                        Next
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {connectionsMember && chapterId && (
        <MemberConnectionsDialog
          open={!!connectionsMember}
          onClose={() => setConnectionsMember(null)}
          chapterId={chapterId}
          memberId={connectionsMember.id}
          memberName={connectionsMember.name}
        />
      )}
    </div>
  );
}
