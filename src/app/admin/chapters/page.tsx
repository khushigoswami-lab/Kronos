"use client";

import { useState } from "react";
import Link from "next/link";
import { useChapters, useCreateChapter, useDeleteChapter, useRecalculateScores } from "@/hooks/useChapters";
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
import { ChapterForm } from "@/components/forms/ChapterForm";
import { formatDate, formatCurrency } from "@/lib/utils";
import { Plus, Search, Eye, Trash2, Loader2, Calculator, Archive, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import type { CreateChapterInput } from "@/lib/validations/chapter";

export default function ChaptersPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "all">("all");
  const [page, setPage] = useState(1);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const { data, isLoading, error } = useChapters({
    search: search || undefined,
    status: status === "all" ? undefined : status,
    page,
    limit: 10,
  });

  const createChapter = useCreateChapter();
  const deleteChapter = useDeleteChapter();
  const recalculateScores = useRecalculateScores();
  const [recalculatingId, setRecalculatingId] = useState<string | null>(null);

  const handleCreateChapter = async (formData: {
    name: string;
    membershipFee: number;
    currency: "USD" | "INR" | "GBP" | "EUR" | "AUD" | "CAD";
    timezone: string;
    meetingDay: "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY";
    memberBandId?: string;
  }) => {
    if (!formData.memberBandId) {
      toast.error("Choose a member band");
      return;
    }
    try {
      await createChapter.mutateAsync({
        ...formData,
        memberBandId: formData.memberBandId as CreateChapterInput["memberBandId"],
      });
      setIsDialogOpen(false);
      toast.success("Chapter created successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create chapter");
    }
  };

  const handleDeleteChapter = async (id: string, name: string, isInactive: boolean) => {
    const action = isInactive ? "permanently delete" : "deactivate";
    if (
      !confirm(
        isInactive
          ? `Are you sure you want to permanently delete "${name}"?\n\nThis will remove the chapter, all its data, and free up all associated admin email accounts so they can register again.`
          : `Are you sure you want to deactivate "${name}"?`
      )
    ) {
      return;
    }

    try {
      await deleteChapter.mutateAsync({ id, hard: isInactive });
      toast.success(isInactive ? "Chapter permanently deleted" : "Chapter deactivated successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to ${action} chapter`);
    }
  };

  const handleRecalculateScores = async (id: string, name: string) => {
    if (
      !confirm(
        `Recompute every monthly score for "${name}"? This may take 10-30 seconds.\n\n` +
          `Use this after changing the chapter's annual fee (TYFCB scoring depends on it) or ` +
          `after correcting underlying RawActivityData. Auto-recalc still happens after every ` +
          `BNI fetch — this is the manual escape hatch.`,
      )
    ) {
      return;
    }
    setRecalculatingId(id);
    try {
      const result = await recalculateScores.mutateAsync(id);
      toast.success(
        `Recalculated: ${result.monthsProcessed} months, ${result.membersProcessed} members for ${result.chapterName}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to recalculate scores");
    } finally {
      setRecalculatingId(null);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-foreground">Chapters</h1>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
              Add Chapter
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Chapter</DialogTitle>
              <DialogDescription>
                Add a new BNI chapter to the platform.
              </DialogDescription>
            </DialogHeader>
            <ChapterForm
              onSubmit={handleCreateChapter}
              isLoading={createChapter.isPending}
              submitLabel="Create Chapter"
              requireMemberBand
            />
          </DialogContent>
        </Dialog>
      </div>

      <div className="bg-card rounded-lg shadow border">
        <div className="p-4 border-b flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input
              placeholder="Search chapters..."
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
              setStatus(value as "ACTIVE" | "INACTIVE" | "all");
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
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        ) : error ? (
          <div className="p-6 text-center text-destructive">
            Failed to load chapters. Please try again.
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Slug</TableHead>
                  <TableHead className="text-center">Members</TableHead>
                  <TableHead className="text-center">Admins</TableHead>
                  <TableHead>Fee</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      No chapters found
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.data.map((chapter) => (
                    <TableRow key={chapter.id}>
                      <TableCell className="font-medium">{chapter.name}</TableCell>
                      <TableCell className="text-muted-foreground">{chapter.slug}</TableCell>
                      <TableCell className="text-center">{chapter._count.members}</TableCell>
                      <TableCell className="text-center">{chapter._count.users}</TableCell>
                      <TableCell>
                        {formatCurrency(chapter.membershipFee, chapter.currency)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={chapter.status === "ACTIVE" ? "default" : "secondary"}
                        >
                          {chapter.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDate(chapter.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {chapter.status === "ACTIVE" && (
                            <Link href={`/${chapter.slug}/slide-manager`}>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="transition-colors duration-150"
                                aria-label={`Open Slide Manager for ${chapter.name}`}
                                title={`Open Slide Manager for ${chapter.name}`}
                              >
                                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </Link>
                          )}
                          <Link href={`/admin/chapters/${chapter.id}`}>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="transition-colors duration-150"
                              aria-label={`View details for ${chapter.name}`}
                            >
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </Link>
                          {chapter.status === "ACTIVE" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="transition-colors duration-150"
                              onClick={() => handleRecalculateScores(chapter.id, chapter.name)}
                              disabled={recalculatingId !== null}
                              aria-label={`Recalculate scores for ${chapter.name}`}
                              title="Recalculate every monthly score from RawActivityData (use after changing the annual fee)"
                            >
                              {recalculatingId === chapter.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Calculator className="h-4 w-4" aria-hidden="true" />
                              )}
                            </Button>
                          )}
                          {chapter.status === "ACTIVE" ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="transition-colors duration-150"
                              onClick={() => handleDeleteChapter(chapter.id, chapter.name, false)}
                              disabled={deleteChapter.isPending}
                              aria-label={`Archive ${chapter.name}`}
                              title="Archive Chapter (Deactivate)"
                            >
                              <Archive className="h-4 w-4 text-amber-600" aria-hidden="true" />
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="transition-colors duration-150"
                              onClick={() => handleDeleteChapter(chapter.id, chapter.name, true)}
                              disabled={deleteChapter.isPending}
                              aria-label={`Permanently Delete ${chapter.name}`}
                              title="Permanently Delete Chapter"
                            >
                              <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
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
                <p className="text-sm text-muted-foreground">
                  Showing {(page - 1) * 10 + 1} to{" "}
                  {Math.min(page * 10, data.pagination.total)} of{" "}
                  {data.pagination.total} chapters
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
