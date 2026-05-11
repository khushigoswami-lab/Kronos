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
 * Two-step CSV upload flow:
 *   1) User picks a file → we read it into memory
 *   2) User clicks "Import"; we POST and either succeed or display per-row errors
 *
 * Errors are listed in a scrollable region — NEVER write partial state on error.
 * The CSV format is exactly `seat,member_name` with header (locked R13 decision).
 */
export function ImportCsvDialog({
  open,
  chapterId,
  onOpenChange,
  onSuccess,
}: ImportCsvDialogProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [errors, setErrors] = useState<CsvImportError[] | null>(null);
  const [success, setSuccess] = useState<{ imported: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importMutation = useImportCsv(chapterId);

  const reset = useCallback(() => {
    setFileName(null);
    setCsvText(null);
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

  const handleFile = useCallback((file: File) => {
    setErrors(null);
    setSuccess(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setCsvText(text);
    };
    reader.onerror = () => {
      setErrors([{ row: 0, message: "Failed to read file." }]);
      setCsvText(null);
    };
    reader.readAsText(file);
  }, []);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleImport = useCallback(async () => {
    if (!csvText) return;
    setErrors(null);
    setSuccess(null);
    try {
      const out = await importMutation.mutateAsync({ csv: csvText });
      setSuccess({ imported: out.imported });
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
  }, [csvText, importMutation, onSuccess]);

  const isImporting = importMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Import seating from CSV</DialogTitle>
          <DialogDescription>
            Two-column CSV with header <code>seat,member_name</code>. Member
            names must exactly match an active member. The current draft will
            be replaced; the published arrangement is never modified.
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
              {fileName ? fileName : "Choose CSV file…"}
            </span>
          </label>
          <input
            id="seating-csv-file"
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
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
              className="rounded p-3 flex items-center gap-2 text-[12px]"
              style={{
                background: "rgba(34,197,94,0.10)",
                border: "1px solid rgba(34,197,94,0.45)",
                color: "var(--foreground)",
              }}
            >
              <CheckCircle2 className="w-4 h-4" style={{ color: "rgb(22,163,74)" }} />
              Imported {success.imported}{" "}
              {success.imported === 1 ? "seat" : "seats"} into the draft. Click
              Publish on the seating page to make it live.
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
              disabled={!csvText || isImporting}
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
