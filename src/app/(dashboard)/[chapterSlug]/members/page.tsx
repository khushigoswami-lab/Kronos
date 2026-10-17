"use client";

import { useState } from "react";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useMembers } from "@/hooks/useMembers";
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

export default function MembersPage() {
  const { selectedChapterId: chapterId, isSuperAdmin } = useChapterContext();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "ON_LEAVE" | "RECENTLY_REMOVED" | "ARCHIVED" | "all">("ACTIVE");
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

  const getStatusBadgeVariant = (memberStatus: string, isArchived?: boolean) => {
    if (isArchived) return "destructive";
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
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-foreground">Members</h1>
      </div>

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
              setStatus(value as "ACTIVE" | "INACTIVE" | "ON_LEAVE" | "RECENTLY_REMOVED" | "ARCHIVED" | "all");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ACTIVE">Active Members</SelectItem>
              <SelectItem value="RECENTLY_REMOVED">Recently Removed (30d)</SelectItem>
              <SelectItem value="INACTIVE">Inactive Members</SelectItem>
              <SelectItem value="ARCHIVED">Archived (&gt;30d)</SelectItem>
              <SelectItem value="ON_LEAVE">On Leave</SelectItem>
              <SelectItem value="all">All Members</SelectItem>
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
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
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
