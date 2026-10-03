"use client";

import { useState, useEffect, useRef } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { CredentialForm, FetchStatusCard, FetchButton } from "@/components/bni-automation";
import { CloudDownload } from "lucide-react";

interface CredentialStatus {
  hasCredentials: boolean;
  isValidated: boolean;
  lastValidatedAt: Date | null;
  validationError: string | null;
  bniConnectChapterName?: string | null;
}

export function BniAutomationTab() {
  const { selectedChapterId } = useChapterContext();
  const commandKeysRef = useRef(new Map<string, string>());
  const validationKeysRef = useRef(new Map<string, string>());
  return <ChapterAutomationTab key={selectedChapterId ?? "none"} selectedChapterId={selectedChapterId} commandKeysRef={commandKeysRef} validationKeysRef={validationKeysRef} />;
}

function ChapterAutomationTab({ selectedChapterId, commandKeysRef, validationKeysRef }: {
  selectedChapterId: string | null;
  commandKeysRef: { current: Map<string, string> };
  validationKeysRef: { current: Map<string, string> };
}) {
  const [credentialStatus, setCredentialStatus] = useState<CredentialStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  useEffect(() => {
    if (!selectedChapterId) {
      setIsLoading(false);
      return;
    }

    async function fetchCredentialStatus() {
      try {
        const response = await fetch(`/api/chapters/${selectedChapterId}/bni-credentials`);
        if (response.ok) {
          const data = await response.json();
          if (!activeRef.current) return;
          setCredentialStatus({
            hasCredentials: data.hasCredentials,
            isValidated: data.isValidated || false,
            lastValidatedAt: data.lastValidatedAt ? new Date(data.lastValidatedAt) : null,
            validationError: data.hasValidationError
              ? "Credential validation failed. Update the credentials and validate again."
              : null,
            bniConnectChapterName: data.bniConnectChapterName ?? null,
          });
        }
      } catch (error) {
        console.error("Failed to fetch credential status:", error);
      } finally {
        if (activeRef.current) setIsLoading(false);
      }
    }

    fetchCredentialStatus();
  }, [selectedChapterId]);

  const handleCredentialsSaved = () => {
    // Refresh credential status after save
    if (selectedChapterId && activeRef.current) {
      fetch(`/api/chapters/${selectedChapterId}/bni-credentials`)
        .then((res) => res.json())
        .then((data) => {
          if (!activeRef.current) return;
          setCredentialStatus({
            hasCredentials: data.hasCredentials,
            isValidated: data.isValidated || false,
            lastValidatedAt: data.lastValidatedAt ? new Date(data.lastValidatedAt) : null,
            validationError: data.hasValidationError
              ? "Credential validation failed. Update the credentials and validate again."
              : null,
            bniConnectChapterName: data.bniConnectChapterName ?? null,
          });
          setRefreshTrigger((prev) => prev + 1);
        })
        .catch((error) => console.error("Failed to refresh credential status:", error));
    }
  };

  const handleFetchStarted = () => {
    setRefreshTrigger((prev) => prev + 1);
  };

  if (!selectedChapterId) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-muted-foreground">
            Please select a chapter to configure BNI automation.
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
              <CloudDownload className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>BNI Connect Automation</CardTitle>
              <CardDescription>
                Configure automatic report fetching and credential sync from BNI Connect Global
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-8 text-center text-muted-foreground">
              Loading...
            </div>
          ) : (
            <CredentialForm
              chapterId={selectedChapterId}
              initialStatus={credentialStatus || undefined}
              onSaved={handleCredentialsSaved}
              validationKeysRef={validationKeysRef}
            />
          )}
        </CardContent>
      </Card>

      {credentialStatus?.hasCredentials && (
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle>Report Fetching & Status</CardTitle>
                <CardDescription>
                  View automated report sync status or trigger an immediate report fetch
                </CardDescription>
              </div>
              <FetchButton
                chapterId={selectedChapterId}
                hasCredentials={credentialStatus.hasCredentials}
                onFetchStarted={handleFetchStarted}
              />
            </div>
          </CardHeader>
          <CardContent>
            <FetchStatusCard chapterId={selectedChapterId} refreshTrigger={refreshTrigger} commandKeysRef={commandKeysRef} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">About Auto-Fetch</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p>
            Save your BNI Connect credentials, validate them, then enable scheduled fetches when ready. Enabled schedules:
          </p>
          <ul className="list-disc list-inside space-y-1 ml-2">
            <li>Fetch PALMS, Sponsor, and Slips Audit reports on a schedule</li>
            <li>Update member scores and traffic light status</li>
            <li>Keep your data fresh without manual uploads</li>
          </ul>
          <p className="mt-4">
            The badge in the Traffic Lights Report header shows the status of automatic fetching.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
