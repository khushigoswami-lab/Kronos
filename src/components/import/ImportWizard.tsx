"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FileDropzone } from "./FileDropzone";
import { MemberMatchPreview } from "./MemberMatchPreview";
import { ImportResults } from "./ImportResults";
import { useImportPreview, useImport } from "@/hooks/useImport";
import type { ImportPreviewResult, ImportResult } from "@/types/import";

interface ImportWizardProps {
  chapterId: string;
}

type WizardStep = "period" | "files" | "preview" | "importing" | "results";

export function ImportWizard({ chapterId }: ImportWizardProps) {
  const [step, setStep] = useState<WizardStep>("period");

  // Form state
  const [reportMonth, setReportMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [weeksInPeriod, setWeeksInPeriod] = useState(4);
  const [isCurrentMonth, setIsCurrentMonth] = useState(false);
  const [includeSponsors, setIncludeSponsors] = useState(false);

  // File state
  const [palmsFile, setPalmsFile] = useState<File | null>(null);
  const [slipsFile, setSlipsFile] = useState<File | null>(null);
  const [sponsorFile, setSponsorFile] = useState<File | null>(null);

  // Preview and results
  const [previewData, setPreviewData] = useState<ImportPreviewResult | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  // Mutations
  const previewMutation = useImportPreview(chapterId);
  const importMutation = useImport(chapterId);

  const handleGeneratePreview = useCallback(async () => {
    if (!palmsFile) return;

    try {
      const result = await previewMutation.mutateAsync({
        palmsFile,
        slipsFile: slipsFile || undefined,
        sponsorFile: sponsorFile || undefined,
        reportMonth,
        weeksInPeriod,
      });

      setPreviewData(result.data);
      setStep("preview");
    } catch (error) {
      console.error("Preview failed:", error);
    }
  }, [palmsFile, slipsFile, sponsorFile, reportMonth, weeksInPeriod, previewMutation]);

  const handleImport = useCallback(async () => {
    if (!palmsFile) return;

    setStep("importing");

    try {
      const result = await importMutation.mutateAsync({
        palmsFile,
        slipsFile: slipsFile || undefined,
        sponsorFile: sponsorFile || undefined,
        reportMonth,
        weeksInPeriod,
      });

      setImportResult(result.data);
      setStep("results");
    } catch (error) {
      console.error("Import failed:", error);
      setStep("preview");
    }
  }, [palmsFile, slipsFile, sponsorFile, reportMonth, weeksInPeriod, importMutation]);

  const handleReset = useCallback(() => {
    setStep("period");
    setPalmsFile(null);
    setSlipsFile(null);
    setSponsorFile(null);
    setPreviewData(null);
    setImportResult(null);
  }, []);

  // Step 1: Period Selection
  if (step === "period") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Step 1: Select Report Period</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="reportMonth">Report Month</Label>
              <Input
                id="reportMonth"
                type="month"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="weeksInPeriod">Weeks in Period</Label>
              <Select
                value={String(weeksInPeriod)}
                onValueChange={(v) => setWeeksInPeriod(parseInt(v, 10))}
              >
                <SelectTrigger id="weeksInPeriod">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">3 weeks</SelectItem>
                  <SelectItem value="4">4 weeks</SelectItem>
                  <SelectItem value="5">5 weeks</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Checkbox
              id="isCurrentMonth"
              checked={isCurrentMonth}
              onCheckedChange={(checked) => {
                setIsCurrentMonth(Boolean(checked));
                if (!checked) setSlipsFile(null);
              }}
            />
            <Label htmlFor="isCurrentMonth" className="font-normal">
              This is the current month (include Slips Audit for recent
              transactions)
            </Label>
          </div>

          <div className="flex items-center space-x-2">
            <Checkbox
              id="includeSponsors"
              checked={includeSponsors}
              onCheckedChange={(checked) => {
                setIncludeSponsors(Boolean(checked));
                if (!checked) setSponsorFile(null);
              }}
            />
            <Label htmlFor="includeSponsors" className="font-normal">
              Include Sponsor Report
            </Label>
          </div>

          <div className="flex justify-end">
            <Button onClick={() => setStep("files")}>Next: Upload Files</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Step 2: File Upload
  if (step === "files") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Step 2: Upload Files</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <FileDropzone
            label="PALMS Report"
            description="XLS file from BNI Connect (Chapter > Summary PALMS Report)"
            required
            file={palmsFile}
            onFileSelect={setPalmsFile}
          />

          {isCurrentMonth && (
            <FileDropzone
              label="Slips Audit Report"
              description="XLS file with current week transactions"
              file={slipsFile}
              onFileSelect={setSlipsFile}
            />
          )}

          {includeSponsors && (
            <FileDropzone
              label="Sponsor Report"
              description="XLS file with sponsorship data"
              file={sponsorFile}
              onFileSelect={setSponsorFile}
            />
          )}

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep("period")}>
              Back
            </Button>
            <Button
              onClick={handleGeneratePreview}
              disabled={!palmsFile || previewMutation.isPending}
            >
              {previewMutation.isPending ? "Analyzing..." : "Preview Import"}
            </Button>
          </div>

          {previewMutation.isError && (
            <div className="p-4 bg-status-error border border-status-error-border rounded-lg text-status-error-text text-sm">
              {previewMutation.error?.message || "Failed to generate preview"}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  // Step 3: Preview
  if (step === "preview" && previewData) {
    const hasErrors = previewData.validationErrors.length > 0;

    return (
      <Card>
        <CardHeader>
          <CardTitle>Step 3: Preview & Validate</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* File Info */}
          {previewData.fileInfo && (
            <div className="p-4 bg-status-info border border-status-info-border rounded-lg">
              <h4 className="font-medium text-status-info-text mb-2">File Information</h4>
              <div className="grid grid-cols-2 gap-2 text-sm text-status-info-text">
                {previewData.fileInfo.palmsChapterName && (
                  <div>
                    <span className="font-medium">Chapter:</span>{" "}
                    {previewData.fileInfo.palmsChapterName}
                  </div>
                )}
                {previewData.fileInfo.palmsDateRange && (
                  <div>
                    <span className="font-medium">Date Range:</span>{" "}
                    {previewData.fileInfo.palmsDateRange}
                  </div>
                )}
                {previewData.fileInfo.slipsTransactionCount !== undefined && (
                  <div>
                    <span className="font-medium">Slips Transactions:</span>{" "}
                    {previewData.fileInfo.slipsTransactionCount}
                  </div>
                )}
                {previewData.fileInfo.sponsorRecordCount !== undefined && (
                  <div>
                    <span className="font-medium">Sponsor Records:</span>{" "}
                    {previewData.fileInfo.sponsorRecordCount}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Validation Errors - Block import */}
          {hasErrors && (
            <div className="p-4 bg-status-error border border-status-error-border rounded-lg">
              <h4 className="font-medium text-status-error-text mb-2 flex items-center gap-2">
                <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
                Validation Errors - Import Blocked
              </h4>
              <p className="text-sm text-status-error-text mb-2">
                The following errors must be resolved before importing. Please check that you have uploaded the correct files.
              </p>
              <ul className="list-disc list-inside text-sm text-status-error-text">
                {previewData.validationErrors.map((error, i) => (
                  <li key={i}>{error}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Validation Warnings */}
          {previewData.validationWarnings.length > 0 && (
            <div className="p-4 bg-status-warning border border-status-warning-border rounded-lg">
              <h4 className="font-medium text-status-warning-text mb-2 flex items-center gap-2">
                <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                Warnings
              </h4>
              <ul className="list-disc list-inside text-sm text-status-warning-text">
                {previewData.validationWarnings.map((warning, i) => (
                  <li key={i}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Summary - only show if no errors */}
          {!hasErrors && (
            <div className="p-4 bg-muted/50 rounded-lg">
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <div className="text-lg font-bold">{previewData.reportMonth}</div>
                  <div className="text-sm text-muted-foreground">Report Period</div>
                </div>
                <div>
                  <div className="text-lg font-bold">
                    {previewData.expectedChanges.newRecords}
                  </div>
                  <div className="text-sm text-muted-foreground">New Records</div>
                </div>
                <div>
                  <div className="text-lg font-bold">
                    {previewData.expectedChanges.updatedRecords}
                  </div>
                  <div className="text-sm text-muted-foreground">Updates</div>
                </div>
              </div>
            </div>
          )}

          {/* Member matches */}
          <MemberMatchPreview matchResult={previewData.memberMatches} />

          {/* Sample data */}
          <div>
            <h4 className="font-medium mb-2">Sample Data</h4>
            <div className="overflow-x-auto">
              <pre className="p-4 bg-muted rounded-lg text-xs">
                {JSON.stringify(previewData.sampleData, null, 2)}
              </pre>
            </div>
          </div>

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep("files")}>
              Back
            </Button>
            <Button
              onClick={handleImport}
              disabled={hasErrors || importMutation.isPending}
              title={hasErrors ? "Fix validation errors before importing" : undefined}
            >
              {importMutation.isPending ? "Importing..." : "Import Data"}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Step 4: Importing (loading state)
  if (step === "importing") {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto" />
            <h3 className="mt-4 text-lg font-medium">Importing Data...</h3>
            <p className="text-sm text-muted-foreground">
              This may take a moment. Please don&apos;t close this page.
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
          <CardTitle>Import Complete</CardTitle>
        </CardHeader>
        <CardContent>
          <ImportResults result={importResult} onReset={handleReset} />
        </CardContent>
      </Card>
    );
  }

  return null;
}
