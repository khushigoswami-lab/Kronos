"use client";

import { useCallback, useRef, useState } from "react";
import { Loader2, Upload, AlertCircle, CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useImportCsv,
  CsvImportValidationError,
  type CsvImportError,
} from "@/hooks/useSeating";

type ImportCsvDialogProps = {
  open: boolean;
  chapterId: string;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (imported: number) => void;
};

/**
 * Two-step upload flow:
 *   1) User picks a CSV/Excel file → we hold onto the File
 *   2) User clicks "Import"; we POST and either succeed (with optional
 *      per-row warnings for unmatched names) or display per-row errors
 *
 * Errors are listed in a scrollable region — NEVER write partial state on error.
 * A successful import may still carry `warnings` for rows that didn't
 * resolve to an active member — those seats are simply skipped, everything
 * else still imports (locked R13/import-fix decision: partial success).
 */
export function ImportCsvDialog({
  open,
  chapterId,
  onOpenChange,
  onSuccess,
}: ImportCsvDialogProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<CsvImportError[] | null>(null);
  const [success, setSuccess] = useState<{ imported: number; warnings: CsvImportError[] } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importMutation = useImportCsv(chapterId);

  const reset = useCallback(() => {
    setFileName(null);
    setFile(null);
    setErrors(null);
    setSuccess(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleClose = useCallback(
    (next: boolean) => {
      onOpenChange(next);
      if (!next) {
        // Defer the reset until the dialog finishes its close transition so the
        // contents don't visibly clear during the animation.
        setTimeout(reset, 200);
      }
    },
    [onOpenChange, reset]
  );

  const handleFile = useCallback((selected: File) => {
    setErrors(null);
    setSuccess(null);
    setFileName(selected.name);
    setFile(selected);
  }, []);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selected = e.target.files?.[0];
      if (selected) handleFile(selected);
    },
    [handleFile]
  );

  const handleImport = useCallback(async () => {
    if (!file) return;
    setErrors(null);
    setSuccess(null);
    try {
      const out = await importMutation.mutateAsync({ file });
      setSuccess({ imported: out.imported, warnings: out.warnings });
      onSuccess?.(out.imported);
    } catch (err) {
      if (err instanceof CsvImportValidationError) {
        setErrors(err.errors);
      } else {
        setErrors([
          {
            row: 0,
            message: err instanceof Error ? err.message : "Import failed.",
          },
        ]);
      }
    }
  }, [file, importMutation, onSuccess]);

  const isImporting = importMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Import seating from CSV or Excel</DialogTitle>
          <DialogDescription>
            Upload a two-column file (.csv, .xls, .xlsx) with header{" "}
            <code>seat,member_name</code>, or a BNI sitting-arrangement Excel
            chart (names next to seat numbers). Member names are matched after
            normalizing case, spacing and title prefixes (e.g. &quot;CA&quot;,
            &quot;Dr.&quot;). Use &quot;VISITOR&quot; for empty visitor seats.
            The current draft will be replaced; the published arrangement is
            never modified. After you publish, this seat order drives weekly
            presenters in PPT auto-generate.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-2">
          {/* File picker */}
          <label
            htmlFor="seating-csv-file"
            className="flex items-center gap-2 px-3 py-2 rounded border border-dashed cursor-pointer text-[13px] hover:bg-[var(--accent)] transition-colors"
            style={{
              borderColor: "var(--border)",
              color: "var(--foreground)",
              background: fileName ? "var(--card)" : "transparent",
            }}
          >
            <Upload className="w-4 h-4" />
            <span className="flex-1 truncate">
              {fileName ? fileName : "Choose CSV or Excel file…"}
            </span>
          </label>
          <input
            id="seating-csv-file"
            ref={fileInputRef}
            type="file"
            accept=".csv,.xls,.xlsx"
            className="hidden"
            onChange={handleFileChange}
          />

          {/* Format hint */}
          <pre
            className="text-[10px] leading-[1.5] rounded p-2 overflow-x-auto"
            style={{
              fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
              background: "var(--card)",
              border: "1px solid var(--border)",
              color: "var(--muted-foreground)",
            }}
          >{`seat,member_name
1,Alice Smith
4,Bob Jones`}</pre>

          {/* Errors */}
          {errors && errors.length > 0 && (
            <div
              role="alert"
              className="rounded p-3 max-h-44 overflow-y-auto"
              style={{
                background: "rgba(207,32,46,0.08)",
                border: "1px solid var(--bni-red, #CF202E)",
              }}
            >
              <div
                className="flex items-center gap-2 text-[12px] font-semibold mb-2"
                style={{ color: "var(--bni-red, #CF202E)" }}
              >
                <AlertCircle className="w-4 h-4" />
                {errors.length === 1
                  ? "1 error — nothing was saved"
                  : `${errors.length} errors — nothing was saved`}
              </div>
              <ul className="space-y-1 text-[12px]">
                {errors.map((e, i) => (
                  <li
                    key={i}
                    className="flex gap-2"
                    style={{ color: "var(--foreground)" }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                        color: "var(--text-subtle, var(--muted-foreground))",
                        minWidth: "3em",
                      }}
                    >
                      {e.row > 0 ? `r${e.row}` : "—"}
                    </span>
                    <span>{e.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Success */}
          {success && (
            <div
              role="status"
              className="rounded p-3 flex flex-col gap-2 text-[12px]"
              style={{
                background: "rgba(34,197,94,0.10)",
                border: "1px solid rgba(34,197,94,0.45)",
                color: "var(--foreground)",
              }}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" style={{ color: "rgb(22,163,74)" }} />
                Imported {success.imported}{" "}
                {success.imported === 1 ? "seat" : "seats"} into the draft. Click
                Publish on the seating page to make it live.
              </div>

              {success.warnings.length > 0 && (
                <div
                  className="rounded p-2 max-h-32 overflow-y-auto"
                  style={{
                    background: "rgba(0,0,0,0.03)",
                    border: "1px dashed var(--border)",
                  }}
                >
                  <div
                    className="flex items-center gap-2 font-semibold mb-1"
                    style={{ color: "var(--muted-foreground)" }}
                  >
                    <AlertCircle className="w-3.5 h-3.5" />
                    {(() => {
                      const skippedCount = success.warnings.filter(
                        (w) => !w.message.includes("added as a new member")
                      ).length;
                      const noticeCount = success.warnings.length - skippedCount;
                      if (skippedCount > 0 && noticeCount > 0) {
                        return `${skippedCount} row${skippedCount === 1 ? "" : "s"} skipped, ${noticeCount} notice${noticeCount === 1 ? "" : "s"} — need attention`;
                      }
                      if (skippedCount > 0) {
                        return skippedCount === 1
                          ? "1 row skipped — needs attention"
                          : `${skippedCount} rows skipped — need attention`;
                      }
                      return noticeCount === 1
                        ? "1 notice — needs attention"
                        : `${noticeCount} notices — need attention`;
                    })()}
                  </div>
                  <ul className="space-y-1">
                    {success.warnings.map((w, i) => (
                      <li key={i} className="flex gap-2">
                        <span
                          style={{
                            fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                            color: "var(--text-subtle, var(--muted-foreground))",
                            minWidth: "3em",
                          }}
                        >
                          {w.row > 0 ? `r${w.row}` : "—"}
                        </span>
                        <span>{w.message}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleClose(false)} disabled={isImporting}>
            {success ? "Close" : "Cancel"}
          </Button>
          {!success && (
            <Button
              onClick={handleImport}
              disabled={!file || isImporting}
            >
              {isImporting ? (
                <>
                  <Loader2 className="w-3 h-3 mr-2 animate-spin" />
                  Importing…
                </>
              ) : (
                "Import to draft"
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
