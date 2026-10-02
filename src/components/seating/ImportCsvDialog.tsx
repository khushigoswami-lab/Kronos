"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Upload, AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { runSeatingMutation, seatingKeys } from "@/hooks/useSeating";
import { applySeatingImport, previewSeatingImport, SeatingImportError, type ImportGuard, type SeatingImportPreview } from "@/lib/seating/import-client";
import type { ImportResolutions, ImportPreviewRow } from "@/lib/seating/import-reconciliation";

type ImportCsvDialogProps = {
  open: boolean; chapterId: string; onOpenChange: (open: boolean) => void;
  onSuccess?: (imported: number) => void; draftGuard?: ImportGuard; isBusy?: boolean;
};
export function ImportCsvDialog({ open, chapterId, onOpenChange, onSuccess, isBusy = false }: ImportCsvDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<SeatingImportPreview | null>(null);
  const [resolutions, setResolutions] = useState<ImportResolutions>({});
  const [needsReview, setNeedsReview] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const importMutation = useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: (input: { file: File; resolutions: ImportResolutions; guard: ImportGuard }) =>
      runSeatingMutation(queryClient, chapterId, () => applySeatingImport(chapterId, input.file, input.resolutions, input.guard)),
  });
  const pending = isPreviewing || importMutation.isPending;
  const blocked = pending || isBusy;
  const reset = () => {
    setFile(null); setPreview(null); setResolutions({}); setNeedsReview(false);
    setError(null); setSuccess(null);
    if (inputRef.current) inputRef.current.value = "";
  };
  const close = (next: boolean) => {
    if (pending) return;
    onOpenChange(next);
    if (!next) reset();
  };
  const review = async () => {
    if (!file || blocked) return;
    setIsPreviewing(true); setError(null);
    try {
      setPreview(await previewSeatingImport(chapterId, file, resolutions));
      setNeedsReview(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Preview failed.");
    } finally { setIsPreviewing(false); }
  };
  const apply = async () => {
    if (!file || !preview?.canApply || needsReview || blocked) return;
    setError(null);
    try {
      const result = await importMutation.mutateAsync({ file, resolutions, guard: preview.guard });
      setSuccess(result.imported); onSuccess?.(result.imported);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Import failed.");
      if (caught instanceof SeatingImportError) {
        if (caught.preview) setPreview(caught.preview);
        if (caught.status === 409) setNeedsReview(true);
      }
    }
  };
  const choose = (row: ImportPreviewRow, value: string) => {
    setResolutions((current) => ({ ...current, [row.rowId]: value === "__exclude__"
      ? { memberId: row.candidates.length ? null : row.memberId ?? current[row.rowId]?.memberId ?? null, exclude: true }
      : { memberId: value || null } }));
    setNeedsReview(true); setSuccess(null); setError(null);
  };
  const memberName = (id: string | null) => {
    const member = preview?.roster.find((item) => item.id === id);
    return member ? `${member.firstName} ${member.lastName}`.trim() : "Unresolved member";
  };

  return <Dialog open={open} onOpenChange={close}>
    <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Import seating from CSV or Excel</DialogTitle>
        <DialogDescription>
          Preview the workbook, select existing chapter members, and choose one retained seat for each repeated member.
          Visitor labels, vacant categories and blank positions are excluded. Original seat numbers are preserved.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-2">
        <label htmlFor="seating-csv-file" className="flex min-h-11 cursor-pointer items-center gap-2 rounded border border-dashed p-3 text-sm">
          <Upload className="h-4 w-4" /><span className="truncate">{file?.name ?? "Choose CSV or Excel file"}</span>
        </label>
        <input ref={inputRef} id="seating-csv-file" aria-label="Seating file" type="file" accept=".csv,.xls,.xlsx" className="sr-only"
          disabled={blocked} onChange={(event) => {
            const selected = event.target.files?.[0];
            if (selected) { setFile(selected); setPreview(null); setResolutions({}); setNeedsReview(false); setError(null); setSuccess(null); }
          }} />
        <p className="text-xs text-muted-foreground">Use a sitting-arrangement chart or columns <code>seat,member_name</code>. Apply replaces the current draft.</p>
        {error && <div role="alert" className="flex gap-2 rounded border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span>
        </div>}
        {preview && success === null && <>
          <div className="rounded border bg-muted/30 p-3 text-sm" aria-live="polite">
            <span className="font-medium">{preview.assignments.length} members ready</span>
            <span className="text-muted-foreground"> · {preview.excluded.labels} labels · {preview.excluded.blanks} blank positions excluded</span>
            {preview.excluded.duplicates > 0 && <p className="mt-1">{preview.excluded.duplicates} duplicate occurrence{preview.excluded.duplicates === 1 ? "" : "s"} excluded by your choices.</p>}
            {needsReview && <p className="mt-1 font-medium">Review choices to validate the updated selections.</p>}
          </div>
          {preview.locks.length > 0 && <div className="rounded border p-3 text-sm">
            <p className="mb-1 font-medium">Current explicit locks must keep their member and seat</p>
            <ul className="space-y-1">{preview.locks.map((lock) => <li key={lock.seatNumber}>
              Seat {lock.seatNumber}: {memberName(lock.memberId)} · {lock.assignmentType === "ROLE_LOCKED" ? "role lock" : "person lock"}
            </li>)}</ul>
          </div>}
          {preview.issues.filter((issue) => !issue.rowId).length > 0 && <ul className="space-y-1 text-sm text-destructive">
            {preview.issues.filter((issue) => !issue.rowId).map((issue, index) => <li key={index}>{issue.message}</li>)}
          </ul>}
          <div className="max-h-[42vh] overflow-auto rounded border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-muted"><tr><th className="p-3">Seat / source</th><th className="p-3">Workbook name</th><th className="p-3">Chapter member</th></tr></thead>
              <tbody>{preview.rows.filter((row) => row.excludedReason !== "blank" && row.excludedReason !== "label").map((row) => {
                const selected = resolutions[row.rowId];
                const value = selected?.exclude ? "__exclude__" : selected ? selected.memberId ?? "" : row.status === "resolved" ? row.memberId ?? "" : "";
                const duplicate = row.excludedReason === "duplicate" || row.issues.some((issue) => /multiple seats|duplicate|repeated|retained/i.test(issue));
                const suggestions = preview.roster.filter((member) => row.suggestions.includes(member.id));
                return <tr key={row.rowId} className="border-t align-top">
                  <td className="whitespace-nowrap p-3 font-mono">{row.seat}<span className="block text-xs text-muted-foreground">{row.source.nameCell}</span></td>
                  <td className="p-3">{row.memberName}
                    {row.issues.length > 0 && <p className="mt-1 max-w-60 text-xs text-destructive">{row.issues.join(" ")}</p>}
                  </td>
                  <td className="min-w-56 p-3">
                    <select aria-label={`Member for seat ${row.seat}, row ${row.rowIndex}`} value={value} disabled={blocked}
                      onChange={(event) => choose(row, event.target.value)} className="min-h-11 w-full rounded border bg-background px-2 text-sm">
                      <option value="">Choose existing member</option>
                      {duplicate && <option value="__exclude__">Exclude duplicate occurrence</option>}
                      {suggestions.length > 0 && <optgroup label="Name suggestions">{suggestions.map((member) => <option key={member.id} value={member.id}>
                        {member.firstName} {member.lastName} · {member.email ?? member.id}
                      </option>)}</optgroup>}
                      <optgroup label="All active chapter members">{preview.roster.map((member) => <option key={member.id} value={member.id}>
                        {member.firstName} {member.lastName} · {member.email ?? member.id}
                      </option>)}</optgroup>
                    </select>
                  </td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Excluded labels and blank positions ({preview.excluded.labels + preview.excluded.blanks})</summary>
            <ul className="mt-2 space-y-1">{preview.rows.filter((row) => row.excludedReason === "label" || row.excludedReason === "blank").map((row) =>
              <li key={row.rowId}>Seat {row.seat} · {row.source.nameCell}: {row.memberName || "blank"}</li>)}</ul>
          </details>
        </>}
        {success !== null && <div role="status" className="flex items-center gap-2 rounded border p-3 text-sm">
          <CheckCircle2 className="h-4 w-4 text-green-600" />Imported {success} members into the draft.
        </div>}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => close(false)} disabled={pending}>{success !== null ? "Close" : "Cancel"}</Button>
        {success === null && <>
          <Button variant={preview ? "outline" : "default"} onClick={review} disabled={!file || blocked}>
            {isPreviewing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{preview ? "Review choices" : "Preview seating"}
          </Button>
          {preview && <Button onClick={apply} disabled={blocked || needsReview || !preview.canApply}>
            {importMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Import to draft
          </Button>}
        </>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
