"use client";

import { useImportHistory } from "@/hooks/useImport";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useState } from "react";

interface ImportHistoryProps {
  chapterId: string;
}

export function ImportHistory({ chapterId }: ImportHistoryProps) {
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useImportHistory(chapterId, {
    page,
    limit: 10,
  });

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="h-10 bg-muted animate-pulse rounded" />
        <div className="h-10 bg-muted animate-pulse rounded" />
        <div className="h-10 bg-muted animate-pulse rounded" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        Failed to load import history
      </div>
    );
  }

  if (!data?.data || data.data.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        No imports yet. Upload your first report above.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="border rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Period</TableHead>
              <TableHead>Members</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Imported By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.data.map((batch) => (
              <TableRow key={batch.id}>
                <TableCell className="font-medium">
                  {formatDate(batch.importedAt)}
                </TableCell>
                <TableCell>{formatMonth(batch.reportMonth)}</TableCell>
                <TableCell>
                  <span className="text-status-success-text">{batch.rowsSuccessful}</span>
                  {batch.rowsFailed > 0 && (
                    <>
                      {" / "}
                      <span className="text-status-error-text">{batch.rowsFailed}</span>
                    </>
                  )}
                </TableCell>
                <TableCell>
                  <StatusBadge status={batch.status} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {batch.importedBy}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {data.pagination.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Page {data.pagination.page} of {data.pagination.totalPages}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= data.pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: "success" | "partial" }) {
  if (status === "success") {
    return (
      <Badge className="bg-status-success text-status-success-text hover:bg-status-success">
        Success
      </Badge>
    );
  }
  return (
    <Badge className="bg-status-warning text-status-warning-text hover:bg-status-warning">
      Partial
    </Badge>
  );
}

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMonth(month: string): string {
  const [year, monthNum] = month.split("-");
  const date = new Date(parseInt(year), parseInt(monthNum) - 1);
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long" });
}
