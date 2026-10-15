"use client";

import React, { useState, useRef } from "react";
import {
  UploadCloud,
  FileCheck,
  AlertCircle,
  Clock,
  Download,
  CheckCircle2,
  RefreshCw,
  Lock,
} from "lucide-react";

interface PublicRntUploaderProps {
  token: string;
  isLocked: boolean;
  meetingDate: string;
  lockedAtIso: string | null;
  scheduledLockFormatted: string;
  chapterName: string;
}

interface SwapResult {
  downloadId: string;
  meetingDate: string;
  lockedAt: string;
  swapped: string[];
  notFound: string[];
  unchanged: string[];
  duplicates: string[];
  slidesSkipped: number;
}

export function PublicRntUploader({
  token,
  isLocked,
  meetingDate,
  lockedAtIso,
  scheduledLockFormatted,
  chapterName,
}: PublicRntUploaderProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<SwapResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const effectiveLockedAt = result?.lockedAt ?? lockedAtIso;
  const formattedLockedAt = effectiveLockedAt
    ? new Date(effectiveLockedAt).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        timeZoneName: "short",
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const selected = e.dataTransfer.files[0];
      setFile(selected);
      setErrorMessage(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
      setErrorMessage(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setErrorMessage("Please select a .pptx presentation file to upload.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/public/${token}/rnt/upload`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || "Failed to process presentation.");
        return;
      }

      setResult(data);
    } catch {
      setErrorMessage("A network error occurred while uploading. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setResult(null);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  if (!isLocked) {
    return (
      <div className="bg-card border border-border/80 rounded-2xl p-6 sm:p-10 shadow-sm max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-amber-500/10 text-amber-500 rounded-2xl flex items-center justify-center mx-auto">
          <Lock className="w-8 h-8" />
        </div>
        <div>
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-amber-500/15 text-amber-700 dark:text-amber-400 mb-2">
            Locked
          </span>
          <h2 className="text-2xl font-bold text-foreground">
            R&T Number Swap Locked
          </h2>
          <p className="text-muted-foreground mt-2 max-w-md mx-auto text-sm sm:text-base">
            The Referrals & Testimonials number swap opens automatically once the
            chapter report lock completes for the upcoming meeting on{" "}
            <span className="font-semibold text-foreground">{meetingDate}</span>.
          </p>
        </div>

        <div className="bg-muted/50 rounded-xl p-4 flex items-center justify-center gap-3 text-sm text-foreground/80 border border-border/50">
          <Clock className="w-5 h-5 text-muted-foreground flex-shrink-0" />
          <span>
            Scheduled to open:{" "}
            <strong className="text-foreground">{scheduledLockFormatted}</strong>
          </span>
        </div>
      </div>
    );
  }

  if (result) {
    return (
      <div className="bg-card border border-border/80 rounded-2xl p-6 sm:p-10 shadow-sm max-w-3xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-foreground">
                R&T Numbers Updated
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Meeting Date: {result.meetingDate} • Lock Time: {formattedLockedAt}
              </p>
            </div>
          </div>
          <a
            href={`/api/public/${token}/rnt/download/${result.downloadId}`}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-medium shadow-sm hover:opacity-90 transition-opacity"
            download
          >
            <Download className="w-4 h-4" />
            Download Swapped Deck
          </a>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-muted/40 rounded-xl p-4 text-center border border-border/40">
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {result.swapped.length}
            </div>
            <div className="text-xs text-muted-foreground mt-1 uppercase font-semibold">
              Swapped
            </div>
          </div>
          <div className="bg-muted/40 rounded-xl p-4 text-center border border-border/40">
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
              {result.notFound.length}
            </div>
            <div className="text-xs text-muted-foreground mt-1 uppercase font-semibold">
              Not Found
            </div>
          </div>
          <div className="bg-muted/40 rounded-xl p-4 text-center border border-border/40">
            <div className="text-2xl font-bold text-foreground">
              {result.unchanged.length}
            </div>
            <div className="text-xs text-muted-foreground mt-1 uppercase font-semibold">
              Unchanged
            </div>
          </div>
          <div className="bg-muted/40 rounded-xl p-4 text-center border border-border/40">
            <div className="text-2xl font-bold text-foreground">
              {result.duplicates.length}
            </div>
            <div className="text-xs text-muted-foreground mt-1 uppercase font-semibold">
              Duplicates
            </div>
          </div>
        </div>

        {result.swapped.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-2">
              Updated Member Slides ({result.swapped.length})
            </h3>
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1">
              {result.swapped.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium"
                >
                  ✓ {name}
                </span>
              ))}
            </div>
          </div>
        )}

        {result.notFound.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-2">
              Members Not Matched in Presentation ({result.notFound.length})
            </h3>
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1">
              {result.notFound.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium"
                >
                  ? {name}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-border flex justify-end">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-border hover:bg-muted transition-colors text-foreground"
          >
            <RefreshCw className="w-4 h-4" />
            Upload Another Deck
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card border border-border/80 rounded-2xl p-6 sm:p-10 shadow-sm max-w-2xl mx-auto space-y-6">
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
            Lock Completed
          </span>
          <span className="text-xs text-muted-foreground">
            Meeting Date: <strong className="text-foreground">{meetingDate}</strong>
          </span>
        </div>
        <h2 className="text-2xl font-bold text-foreground">
          Swap R&T Numbers
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Upload your PowerPoint presentation to update 1-2-1s, Referrals, and CEUs
          stat boxes with official locked meeting data ({formattedLockedAt}).
        </p>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-start gap-3 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
            isDragging
              ? "border-primary bg-primary/5 scale-[0.99]"
              : file
              ? "border-emerald-500/50 bg-emerald-500/5"
              : "border-border hover:border-border/80 hover:bg-muted/30"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            onChange={handleFileChange}
            className="hidden"
          />

          {file ? (
            <div className="space-y-2">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
                <FileCheck className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-foreground truncate max-w-sm mx-auto">
                {file.name}
              </div>
              <div className="text-xs text-muted-foreground">
                {(file.size / (1024 * 1024)).toFixed(2)} MB • Ready to swap
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="w-12 h-12 rounded-xl bg-muted text-muted-foreground flex items-center justify-center mx-auto">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-foreground">
                Drag and drop your deck (.pptx) here
              </div>
              <div className="text-xs text-muted-foreground">
                or click to browse from your device (up to 100 MB)
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={!file || isSubmitting}
          className="w-full py-3 px-4 rounded-xl bg-primary text-primary-foreground font-medium shadow-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              Swapping presentation numbers...
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4" />
              Upload & Update Numbers
            </>
          )}
        </button>
      </form>
    </div>
  );
}
