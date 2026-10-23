"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, CheckCircle, XCircle, Clock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDistanceToNow } from "date-fns";

type ReportType =
  | "PALMS"
  | "SPONSOR"
  | "SLIPS_AUDIT"
  | "CHAPTER_ROSTER"
  | "MEMBER_TRAINING"
  | "VISITOR";
type AutomationAction = "VALIDATE" | "ENABLE_SCHEDULE" | "DISABLE_SCHEDULE" | "START_INITIAL_SYNC" | "RECONNECT";

interface FetchStatus {
  activeJob: {
    id: string;
    status: string;
    reportTypes: ReportType[];
    createdAt: string;
    startedAt: string | null;
    attempts: number;
  } | null;
  lastFetchByType: Record<
    ReportType,
    {
      success: boolean;
      completedAt: string;
      reportMonth: string;
      error: { hasError: boolean; errorCode: string | null; operatorDescription: string | null };
    } | null
  >;
  schedule: {
    isEnabled: boolean;
    nextScheduledAt: string | null;
  } | null;
  credential: {
    isValidated: boolean;
    lastValidatedAt: string | null;
    error: { hasError: boolean; errorCode: string | null; operatorDescription: string | null };
  } | null;
  automation: {
    scheduleState: "ENABLED" | "DISABLED" | "NEVER_CONFIGURED";
    credentialState: "MISSING" | "VALIDATED" | "INVALID" | "PENDING";
  };
}

interface FetchStatusCardProps {
  chapterId: string;
  refreshTrigger?: number;
  commandKeysRef?: { current: Map<string, string> };
}

const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  PALMS: "PALMS",
  SPONSOR: "Sponsor",
  SLIPS_AUDIT: "Slips Audit",
  CHAPTER_ROSTER: "Chapter Roster",
  MEMBER_TRAINING: "Member Training",
  VISITOR: "Visitor",
};

export function FetchStatusCard({ chapterId, refreshTrigger, commandKeysRef: sharedKeys }: FetchStatusCardProps) {
  const localKeys = useRef(new Map<string, string>());
  const commandKeysRef = sharedKeys ?? localKeys;
  return <ChapterFetchStatusCard key={chapterId} chapterId={chapterId} refreshTrigger={refreshTrigger} commandKeysRef={commandKeysRef} />;
}

function ChapterFetchStatusCard({ chapterId, refreshTrigger, commandKeysRef }: FetchStatusCardProps & {
  commandKeysRef: { current: Map<string, string> };
}) {
  const [status, setStatus] = useState<FetchStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [pendingCommand, setPendingCommand] = useState<AutomationAction | null>(null);
  const hadActiveJobRef = useRef(false);
  const activeRef = useRef(true);
  const fetchVersionRef = useRef(0);
  const { update } = useSession();
  const router = useRouter();

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  const fetchStatus = useCallback(async () => {
    const version = ++fetchVersionRef.current;
    try {
      const response = await fetch(`/api/chapters/${chapterId}/bni-fetch/status`);
      if (!response.ok) {
        throw new Error("Failed to fetch status");
      }
      const data = await response.json();
      if (!activeRef.current || version !== fetchVersionRef.current) return;
      setStatus(data);
      setError(null);
    } catch (err) {
      if (!activeRef.current || version !== fetchVersionRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load status");
    } finally {
      if (activeRef.current && version === fetchVersionRef.current) setIsLoading(false);
    }
  }, [chapterId]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus, refreshTrigger]);

  // Poll while there's an active job
  useEffect(() => {
    if (status?.activeJob) {
      hadActiveJobRef.current = true;
      const interval = setInterval(fetchStatus, 5000);
      return () => clearInterval(interval);
    }
  }, [status?.activeJob, fetchStatus]);

  // When a fetch finishes, refresh the JWT so seat overflow locks the current session.
  useEffect(() => {
    if (status?.activeJob) return;
    if (!hadActiveJobRef.current) return;
    hadActiveJobRef.current = false;

    void (async () => {
      await update({});
      if (activeRef.current) router.refresh();
    })();
  }, [status?.activeJob, update, router]);

  const runCommand = async (action: AutomationAction) => {
    const commandScope = `${chapterId}:${action}`;
    const idempotencyKey = commandKeysRef.current.get(commandScope) ?? crypto.randomUUID();
    commandKeysRef.current.set(commandScope, idempotencyKey);
    setPendingCommand(action);
    setCommandError(null);
    try {
      const response = await fetch(`/api/chapters/${chapterId}/bni-fetch/commands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, idempotencyKey }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Automation command failed");
      }
      commandKeysRef.current.delete(commandScope);
      if (activeRef.current) await fetchStatus();
    } catch (commandFailure) {
      if (!activeRef.current) return;
      setCommandError(
        commandFailure instanceof Error ? commandFailure.message : "Automation command failed",
      );
    } finally {
      if (activeRef.current) setPendingCommand(null);
    }
  };

  if (isLoading) {
    return null;
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-status-error-text">{error}</span>
            <Button variant="ghost" size="sm" onClick={fetchStatus}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">BNI Fetch Status</CardTitle>
          <Button variant="ghost" size="sm" onClick={fetchStatus}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Active Job */}
        {status?.activeJob && (
          <div className="p-3 bg-status-info rounded-md">
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-status-info-text" />
              <span className="text-sm font-medium">
                {status.activeJob.status === "PROCESSING" ? "Fetching" : "Pending"}:{" "}
                {status.activeJob.reportTypes.map((t) => REPORT_TYPE_LABELS[t]).join(", ")}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Started {formatDistanceToNow(new Date(status.activeJob.createdAt), { addSuffix: true })}
              {status.activeJob.attempts > 1 && ` (attempt ${status.activeJob.attempts})`}
            </p>
          </div>
        )}

        {/* Last Fetch by Type */}
        <div className="space-y-2">
          <h4 className="text-sm font-medium">Last Fetch</h4>
          <div className="grid gap-2">
            {(["PALMS", "SPONSOR", "SLIPS_AUDIT", "CHAPTER_ROSTER", "MEMBER_TRAINING"] as ReportType[]).map((type) => {
              const lastFetch = status?.lastFetchByType[type];
              return (
                <div
                  key={type}
                  className="flex items-center justify-between text-sm p-2 rounded-md bg-muted/50"
                >
                  <span>{REPORT_TYPE_LABELS[type]}</span>
                  {lastFetch ? (
                    <div className="flex flex-col items-end gap-0.5">
                      <div className="flex items-center gap-2">
                        {lastFetch.success ? (
                          <CheckCircle className="h-4 w-4 text-status-success-text" />
                        ) : (
                          <XCircle className="h-4 w-4 text-status-error-text" />
                        )}
                        <span className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(lastFetch.completedAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                      {!lastFetch.success && lastFetch.error.hasError && (
                        <span
                          className="text-[11px] text-destructive max-w-[280px] text-right truncate"
                          title={lastFetch.error.operatorDescription ?? undefined}
                        >
                          {lastFetch.error.operatorDescription}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">Never</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Operator-controlled automation state */}
        {status?.automation && (
          <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Scheduled Fetches</span>
              <Badge
                variant="outline"
                className={
                  status.automation.scheduleState === "ENABLED"
                    ? "bg-status-success text-status-success-text"
                    : "bg-muted text-muted-foreground"
                }
              >
                {status.automation.scheduleState === "NEVER_CONFIGURED"
                  ? "Not configured"
                  : status.automation.scheduleState === "ENABLED"
                    ? "Enabled"
                    : "Disabled"}
              </Badge>
            </div>
            {status.automation.credentialState === "MISSING" ? (
              <p className="text-xs text-muted-foreground">
                Save BNI credentials before validation or scheduling can be requested.
              </p>
            ) : status.automation.credentialState !== "VALIDATED" ? (
              <p className="text-xs text-muted-foreground">
                Validate credentials before enabling scheduled fetches or starting the initial sync.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {status.automation.credentialState !== "MISSING" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => runCommand("VALIDATE")}
                  disabled={pendingCommand !== null}
                >
                  {pendingCommand === "VALIDATE" ? "Requesting validation..." : "Validate credentials"}
                </Button>
              )}
              {status.automation.credentialState === "VALIDATED" &&
                status.automation.scheduleState !== "ENABLED" && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => runCommand("ENABLE_SCHEDULE")}
                    disabled={pendingCommand !== null}
                  >
                    Enable scheduled fetches
                  </Button>
                )}
              {status.automation.scheduleState === "ENABLED" && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => runCommand("DISABLE_SCHEDULE")}
                    disabled={pendingCommand !== null}
                  >
                    Disable scheduled fetches
                  </Button>
                  {status.automation.credentialState === "VALIDATED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => runCommand("START_INITIAL_SYNC")}
                      disabled={pendingCommand !== null}
                    >
                      Start initial sync
                    </Button>
                  )}
                </>
              )}
              {status.automation.credentialState !== "MISSING" && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => runCommand("RECONNECT")}
                  disabled={pendingCommand !== null}
                >
                  Reconnect
                </Button>
              )}
            </div>
            {commandError && (
              <p className="text-xs text-status-error-text" role="alert">
                {commandError}
              </p>
            )}
          </div>
        )}

        {/* Schedule timing */}
        {status?.schedule?.isEnabled && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Next scheduled fetch</span>
            {status.schedule.nextScheduledAt ? (
              <span className="text-xs text-muted-foreground">
                <Clock className="inline h-3 w-3 mr-1" />
                {formatDistanceToNow(new Date(status.schedule.nextScheduledAt), {
                  addSuffix: true,
                })}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">Waiting for scheduler</span>
            )}
          </div>
        )}

        {/* Credential Status */}
        {status?.credential && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Credentials</span>
            {status.credential.isValidated ? (
              <Badge variant="outline" className="bg-status-success text-status-success-text">
                <CheckCircle className="h-3 w-3 mr-1" />
                Validated
              </Badge>
            ) : status.credential.error.hasError ? (
              <Badge variant="outline" className="bg-status-error text-status-error-text">
                <XCircle className="h-3 w-3 mr-1" />
                Invalid
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-status-warning text-status-warning-text">
                Pending
              </Badge>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
