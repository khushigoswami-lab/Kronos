"use client";

import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FetchButton } from "./FetchButton";
import { FetchStatusCard } from "./FetchStatusCard";
import { Settings, CloudDownload } from "lucide-react";
import Link from "next/link";

interface BniAutomationSectionProps {
  chapterId: string;
  userRole: "SUPER_ADMIN" | "CHAPTER_ADMIN";
}

interface CredentialStatus {
  hasCredentials: boolean;
  isValidated: boolean;
}

export function BniAutomationSection({ chapterId, userRole }: BniAutomationSectionProps) {
  const commandKeysRef = useRef(new Map<string, string>());
  return <ChapterAutomationSection key={chapterId} chapterId={chapterId} userRole={userRole} commandKeysRef={commandKeysRef} />;
}

function ChapterAutomationSection({ chapterId, commandKeysRef }: BniAutomationSectionProps & {
  commandKeysRef: { current: Map<string, string> };
}) {
  const [credentialStatus, setCredentialStatus] = useState<CredentialStatus | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  useEffect(() => {
    async function fetchCredentialStatus() {
      try {
        const response = await fetch(`/api/chapters/${chapterId}/bni-credentials`);
        if (response.ok) {
          const data = await response.json();
          if (!activeRef.current) return;
          setCredentialStatus({
            hasCredentials: data.hasCredentials,
            isValidated: data.isValidated || false,
          });
        }
      } catch {
        // Ignore errors, will show as not configured
      }
    }

    fetchCredentialStatus();
  }, [chapterId]);

  const handleFetchStarted = () => {
    // Trigger a refresh of the status card
    setRefreshTrigger((prev) => prev + 1);
  };

  return (
    <Card className="mb-6">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CloudDownload className="h-5 w-5" />
              BNI Connect Automation
            </CardTitle>
            <CardDescription>
              Automatically fetch reports from BNI Connect Global
            </CardDescription>
          </div>
          <Link href="/settings?tab=bni-automation">
            <Button variant="outline" size="sm">
              <Settings className="h-4 w-4 mr-2" />
              Configure
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 md:grid-cols-2">
          {/* Fetch Button Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-medium">Manual Fetch</h4>
            </div>
            <FetchButton
              chapterId={chapterId}
              hasCredentials={credentialStatus?.hasCredentials}
              onFetchStarted={handleFetchStarted}
            />
            {!credentialStatus?.hasCredentials && (
              <p className="text-sm text-muted-foreground">
                <Link href="/settings?tab=bni-automation" className="text-primary hover:underline">
                  Configure BNI credentials
                </Link>{" "}
                to enable automatic fetching.
              </p>
            )}
          </div>

          {/* Status Section */}
          <FetchStatusCard chapterId={chapterId} refreshTrigger={refreshTrigger} commandKeysRef={commandKeysRef} />
        </div>
      </CardContent>
    </Card>
  );
}
