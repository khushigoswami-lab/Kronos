"use client";

import { useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileDropzone } from "./FileDropzone";
import { MemberMatchPreview } from "./MemberMatchPreview";
import { ImportResults } from "./ImportResults";
import { useSmartImport } from "@/hooks/useSmartImport";
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import type { BniReportType } from "@/types/import";

interface SmartUploadAreaProps {
  chapterId: string;
  mode: "auto-detect" | "palms" | "sponsor" | "slips";
  title?: string;
  description?: string;
}

const MODE_CONFIG = {
  "auto-detect": {
    title: "Smart Upload",
    description: "Drop any BNI report file and the system will automatically detect the type (PALMS, Sponsor, or Slips Audit).",
    acceptHint: "PALMS, Sponsor, or Slips Audit Report",
    accept: ".xls,.xlsx,.pdf",
  },
  palms: {
    title: "PALMS Report",
    description: "Upload monthly PALMS reports from BNI Connect (Excel or PDF).",
    acceptHint: "PALMS Report (.xls, .xlsx, .pdf)",
    accept: ".xls,.xlsx,.pdf",
  },
  sponsor: {
    title: "Sponsor Report",
    description: "Upload sponsor reports from BNI Connect.",
    acceptHint: "Sponsor Report (.xls, .xlsx)",
    accept: ".xls,.xlsx",
  },
  slips: {
    title: "Slips Audit Report",
    description: "Upload slips audit reports for current week transactions.",
    acceptHint: "Slips Audit Report (.xls, .xlsx)",
    accept: ".xls,.xlsx",
  },
};

const REPORT_TYPE_LABELS: Record<BniReportType, string> = {
  PALMS: "PALMS Report",
  SLIPS_AUDIT: "Slips Audit Report",
  SPONSOR: "Sponsor Report",
  CHAPTER_ROSTER: "Chapter Roster",
  MEMBER_TRAINING: "Member Training",
  VISITOR: "Visitor Report",
};

const REPORT_TYPE_COLORS: Record<BniReportType, string> = {
  PALMS: "bg-status-info text-status-info-text",
  SLIPS_AUDIT: "bg-status-info text-status-info-text",
  SPONSOR: "bg-status-success text-status-success-text",
  CHAPTER_ROSTER: "bg-blue-100 text-blue-800",
  MEMBER_TRAINING: "bg-amber-100 text-amber-800",
  VISITOR: "bg-purple-100 text-purple-800",
};

type UploadStep = "upload" | "detecting" | "preview" | "importing" | "results";

export function SmartUploadArea({
  chapterId,
  mode,
  title,
  description,
}: SmartUploadAreaProps) {
  const config = MODE_CONFIG[mode];
  const [step, setStep] = useState<UploadStep>("upload");
  const [file, setFile] = useState<File | null>(null);

  const {
    detect,
    preview,
    import: doImport,
    reset,
    detectionResult,
    previewResult,
    importResult,
    isDetecting,
    isPreviewing,
    isImporting,
    error,
  } = useSmartImport(chapterId);

  const handleFileSelect = useCallback(async (selectedFile: File | null) => {
    if (!selectedFile) return;

    setFile(selectedFile);
    setStep("detecting");

    // Detect report type
    const detected = await detect(selectedFile, mode === "auto-detect" ? undefined : mode.toUpperCase() as BniReportType);

    if (detected) {
      // Auto-preview after detection
      setStep("preview");
      await preview(selectedFile, detected.type!);
    }
  }, [detect, preview, mode]);

  const handleImport = useCallback(async () => {
    if (!file || !detectionResult?.type) return;

    setStep("importing");
    const result = await doImport(file, detectionResult.type);

    if (result) {
      setStep("results");
    } else {
      setStep("preview");
    }
  }, [file, detectionResult, doImport]);

  const handleReset = useCallback(() => {
    setFile(null);
    setStep("upload");
    reset();
  }, [reset]);

  // Step 1: Upload
  if (step === "upload") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            {title || config.title}
          </CardTitle>
          <CardDescription>
            {description || config.description}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FileDropzone
            label={config.acceptHint}
            description="Drop your file here or click to browse"
            file={null}
            onFileSelect={handleFileSelect}
            accept={config.accept}
          />
        </CardContent>
      </Card>
    );
  }

  // Step 2: Detecting
  if (step === "detecting" || isDetecting) {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="text-center">
            <Loader2 className="h-12 w-12 animate-spin mx-auto text-primary" />
            <h3 className="mt-4 text-lg font-medium">Analyzing File...</h3>
            <p className="text-sm text-muted-foreground">
              Detecting report type and extracting data
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Error state
  if (error) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center">
            <AlertCircle className="h-12 w-12 mx-auto text-destructive" />
            <h3 className="mt-4 text-lg font-medium text-status-error-text">
              Error Processing File
            </h3>
            <p className="text-sm text-muted-foreground mt-2">{error}</p>
            <Button onClick={handleReset} variant="outline" className="mt-4">
              Try Again
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Step 3: Preview
  if (step === "preview" && detectionResult && previewResult) {
    const hasErrors = previewResult.validationErrors.length > 0;

    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Preview Import
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Detected Type Badge */}
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">Detected Type:</span>
            <span className={`px-3 py-1 rounded-full text-sm font-medium ${REPORT_TYPE_COLORS[detectionResult.type!]}`}>
              {REPORT_TYPE_LABELS[detectionResult.type!]}
            </span>
            <span className="text-xs text-muted-foreground">
              ({detectionResult.confidence} confidence)
            </span>
          </div>

          {/* File Info */}
          {previewResult.fileInfo && (
            <div className="p-4 bg-status-info border border-status-info-border rounded-lg">
              <h4 className="font-medium text-status-info-text mb-2">
                File Information
              </h4>
              <div className="grid grid-cols-2 gap-2 text-sm text-status-info-text">
                {previewResult.fileInfo.palmsChapterName && (
                  <div>
                    <span className="font-medium">Chapter:</span>{" "}
                    {previewResult.fileInfo.palmsChapterName}
                  </div>
                )}
                {previewResult.fileInfo.palmsDateRange && (
                  <div>
                    <span className="font-medium">Date Range:</span>{" "}
                    {previewResult.fileInfo.palmsDateRange}
                  </div>
                )}
                {previewResult.fileInfo.slipsTransactionCount !== undefined && (
                  <div>
                    <span className="font-medium">Transactions:</span>{" "}
                    {previewResult.fileInfo.slipsTransactionCount}
                  </div>
                )}
                {previewResult.fileInfo.sponsorRecordCount !== undefined && (
                  <div>
                    <span className="font-medium">Sponsor Records:</span>{" "}
                    {previewResult.fileInfo.sponsorRecordCount}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Validation Errors */}
          {hasErrors && (
            <div className="p-4 bg-status-error border border-status-error-border rounded-lg">
              <h4 className="font-medium text-status-error-text mb-2 flex items-center gap-2">
                <AlertCircle className="h-5 w-5" />
                Validation Errors - Import Blocked
              </h4>
              <ul className="list-disc list-inside text-sm text-status-error-text">
                {previewResult.validationErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Warnings */}
          {previewResult.validationWarnings.length > 0 && (
            <div className="p-4 bg-status-warning border border-status-warning-border rounded-lg">
              <h4 className="font-medium text-status-warning-text mb-2">
                Warnings
              </h4>
              <ul className="list-disc list-inside text-sm text-status-warning-text">
                {previewResult.validationWarnings.map((warning, i) => (
                  <li key={i}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Summary */}
          {!hasErrors && (
            <div className="p-4 bg-muted/50 rounded-lg">
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <div className="text-lg font-bold">{previewResult.reportMonth}</div>
                  <div className="text-sm text-muted-foreground">Report Period</div>
                </div>
                <div>
                  <div className="text-lg font-bold">
                    {previewResult.expectedChanges.newRecords}
                  </div>
                  <div className="text-sm text-muted-foreground">New Records</div>
                </div>
                <div>
                  <div className="text-lg font-bold">
                    {previewResult.expectedChanges.updatedRecords}
                  </div>
                  <div className="text-sm text-muted-foreground">Updates</div>
                </div>
              </div>
            </div>
          )}

          {/* Member Matches */}
          <MemberMatchPreview matchResult={previewResult.memberMatches} />

          {/* Actions */}
          <div className="flex justify-between">
            <Button variant="outline" onClick={handleReset}>
              Cancel
            </Button>
            <Button
              onClick={handleImport}
              disabled={hasErrors || isImporting}
            >
              {isImporting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Importing...
                </>
              ) : (
                "Import Data"
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Step 4: Importing
  if (step === "importing") {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="text-center">
            <Loader2 className="h-12 w-12 animate-spin mx-auto text-primary" />
            <h3 className="mt-4 text-lg font-medium">Importing Data...</h3>
            <p className="text-sm text-muted-foreground">
              Please do not close this page
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Step 5: Results
  if (step === "results" && importResult) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle className="h-5 w-5 text-status-success-text" />
            Import Complete
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ImportResults result={importResult} onReset={handleReset} />
        </CardContent>
      </Card>
    );
  }

  return null;
}
