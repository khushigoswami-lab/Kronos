"use client";

import { useState } from "react";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useMembers, useCreateMember, useDeleteMember } from "@/hooks/useMembers";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { MemberForm } from "@/components/forms/MemberForm";
import { formatDate } from "@/lib/utils";
import { Plus, Search, Eye, Trash2, Loader2, AlertCircle } from "lucide-react";
import { toast } from "sonner";

export default function MembersPage() {
  const { selectedChapterId: chapterId, isSuperAdmin } = useChapterContext();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "ON_LEAVE" | "all">("all");
  const [page, setPage] = useState(1);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const { data, isLoading, error } = useMembers(chapterId ?? null, {
    search: search || undefined,
    status: status === "all" ? undefined : status,
    page,
    limit: 10,
  });

  const createMember = useCreateMember();
  const deleteMember = useDeleteMember();

  const handleCreateMember = async (formData: {
    firstName: string;
    lastName: string;
    email: string;
    company: string;
    category: string;
    joinDate: string;
  }) => {
    if (!chapterId) return;

    try {
      await createMember.mutateAsync({
        chapterId,
        data: formData,
      });
      setIsDialogOpen(false);
      toast.success("Member added successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add member");
    }
  };

  const handleDeleteMember = async (id: string, name: string) => {
    if (!chapterId) return;

    if (!confirm(`Are you sure you want to deactivate "${name}"?`)) {
      return;
    }

    try {
      await deleteMember.mutateAsync({ chapterId, id });
      toast.success("Member deactivated successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to deactivate member");
    }
  };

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
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-gray-500">
          {isSuperAdmin
            ? "Please select a chapter from the chapter selector to view members."
            : "Your account is not assigned to a chapter. Please contact an administrator."}
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Members</h1>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
              Add Member
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Add New Member</DialogTitle>
              <DialogDescription>
                Add a new member to your chapter.
              </DialogDescription>
            </DialogHeader>
            <MemberForm
              onSubmit={handleCreateMember}
              isLoading={createMember.isPending}
              submitLabel="Add Member"
            />
          </DialogContent>
        </Dialog>
      </div>

      <div className="bg-card dark:bg-gray-800 rounded-lg shadow border">
        <div className="p-4 border-b flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" aria-hidden="true" />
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
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" aria-hidden="true" />
          </div>
        ) : error ? (
          <div className="p-6 text-center text-red-500">
            Failed to load members. Please try again.
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  {/* <TableHead>Company</TableHead> */}
                  {/* <TableHead>Category</TableHead> */}
                  <TableHead>Status</TableHead>
                  <TableHead>Join Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-gray-500">
                      No members found
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.data.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell className="font-medium">
                        {member.firstName} {member.lastName}
                      </TableCell>
                      <TableCell className="text-gray-500">{member.email}</TableCell>
                      {/* <TableCell>{member.company}</TableCell> */}
                      {/* <TableCell>{member.category}</TableCell> */}
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(member.status)}>
                          {member.status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDate(member.joinDate)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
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
                          {member.status === "ACTIVE" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="transition-colors duration-150"
                              onClick={() =>
                                handleDeleteMember(
                                  member.id,
                                  `${member.firstName} ${member.lastName}`
                                )
                              }
                              disabled={deleteMember.isPending}
                              aria-label={`Deactivate ${member.firstName} ${member.lastName}`}
                            >
                              <Trash2 className="h-4 w-4 text-red-500" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            {data && data.pagination.totalPages > 1 && (
              <div className="p-4 border-t flex items-center justify-between">
                <p className="text-sm text-gray-500">
                  Showing {(page - 1) * 10 + 1} to{" "}
                  {Math.min(page * 10, data.pagination.total)} of{" "}
                  {data.pagination.total} members
                </p>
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
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
