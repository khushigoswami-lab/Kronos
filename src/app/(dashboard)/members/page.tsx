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
import { Search, Eye, Loader2, AlertCircle, Upload, Camera } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

export default function MembersPage() {
  const { selectedChapterId: chapterId, isSuperAdmin } = useChapterContext();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "ON_LEAVE" | "all">("all");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const { data, isLoading, error, refetch } = useMembers(chapterId ?? null, {
    search: search || undefined,
    status: status === "all" ? undefined : status,
    page,
    limit,
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const handlePhotoUpload = async (memberId: string, file: File) => {
    setUploadingId(memberId);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("memberId", memberId);
    try {
      const res = await fetch("/api/ppt/upload-photo", { method: "POST", body: fd });
      const data = await res.json();
      if (data.photoUrl) {
        toast.success("Photo uploaded");
        refetch();
      } else {
        toast.error(data.error || "Upload failed");
      }
    } catch {
      toast.error("Upload failed");
    } finally {
      setUploadingId(null);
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
                  <TableHead className="w-16">Photo</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                      No members found
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.data.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell>
                        <div className="relative w-10 h-10 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800 flex items-center justify-center group cursor-pointer">
                          {member.photoUrl ? (
                            <img
                              src={member.photoUrl}
                              alt={`${member.firstName} ${member.lastName}`}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-bold text-gray-400">
                              {member.firstName[0]}{member.lastName[0]}
                            </span>
                          )}
                          <label className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer">
                            <Camera className="h-4 w-4 text-white" />
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handlePhotoUpload(member.id, f);
                              }}
                            />
                          </label>
                          {uploadingId === member.id && (
                            <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                              <Loader2 className="h-4 w-4 text-white animate-spin" />
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">
                        {member.firstName} {member.lastName}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {member.chapterRole || "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {member.company}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(member.status)}>
                          {member.status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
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
    </div>
  );
}
