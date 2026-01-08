import { useState, useCallback } from "react";
import type {
  BniReportType,
  ReportDetectionResult,
  ImportPreviewResult,
  ImportResult,
} from "@/types/import";

interface UseSmartImportReturn {
  detect: (file: File, forceType?: BniReportType) => Promise<ReportDetectionResult | null>;
  preview: (file: File, reportType: BniReportType) => Promise<ImportPreviewResult | null>;
  import: (file: File, reportType: BniReportType) => Promise<ImportResult | null>;
  reset: () => void;
  detectionResult: ReportDetectionResult | null;
  previewResult: ImportPreviewResult | null;
  importResult: ImportResult | null;
  isDetecting: boolean;
  isPreviewing: boolean;
  isImporting: boolean;
  error: string | null;
}

export function useSmartImport(chapterId: string): UseSmartImportReturn {
  const [detectionResult, setDetectionResult] = useState<ReportDetectionResult | null>(null);
  const [previewResult, setPreviewResult] = useState<ImportPreviewResult | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detect = useCallback(
    async (file: File, forceType?: BniReportType): Promise<ReportDetectionResult | null> => {
      setIsDetecting(true);
      setError(null);

      try {
        const formData = new FormData();
        formData.append("file", file);
        if (forceType) {
          formData.append("forceType", forceType);
        }

        const response = await fetch(`/api/chapters/${chapterId}/import/detect`, {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "Failed to detect report type");
        }

        const result: ReportDetectionResult = await response.json();
        setDetectionResult(result);

        if (!result.type) {
          setError("Could not detect report type. Please ensure this is a valid BNI report.");
          return null;
        }

        return result;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Detection failed");
        return null;
      } finally {
        setIsDetecting(false);
      }
    },
    [chapterId]
  );

  const preview = useCallback(
    async (file: File, reportType: BniReportType): Promise<ImportPreviewResult | null> => {
      setIsPreviewing(true);
      setError(null);

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("reportType", reportType);

        const response = await fetch(`/api/chapters/${chapterId}/import/preview`, {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "Failed to generate preview");
        }

        const result = await response.json();
        setPreviewResult(result.data);
        return result.data;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Preview failed");
        return null;
      } finally {
        setIsPreviewing(false);
      }
    },
    [chapterId]
  );

  const doImport = useCallback(
    async (file: File, reportType: BniReportType): Promise<ImportResult | null> => {
      setIsImporting(true);
      setError(null);

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("reportType", reportType);

        const response = await fetch(`/api/chapters/${chapterId}/import`, {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "Import failed");
        }

        const result = await response.json();
        setImportResult(result.data);
        return result.data;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Import failed");
        return null;
      } finally {
        setIsImporting(false);
      }
    },
    [chapterId]
  );

  const reset = useCallback(() => {
    setDetectionResult(null);
    setPreviewResult(null);
    setImportResult(null);
    setError(null);
  }, []);

  return {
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
  };
}
