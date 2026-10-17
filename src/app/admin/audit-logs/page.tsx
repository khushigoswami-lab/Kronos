"use client";

import { useEffect, useState, useCallback } from "react";
import { ShieldAlert, RefreshCw, Filter, Clock, User, Building, Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface AuditLogRecord {
  id: string;
  createdAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  chapterId: string | null;
  entityType: string;
  entityId: string | null;
  action: string;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [selectedEntity, setSelectedEntity] = useState<string>("");
  const [selectedAction, setSelectedAction] = useState<string>("");
  const [selectedChapter, setSelectedChapter] = useState<string>("");
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (selectedEntity) params.set("entityType", selectedEntity);
      if (selectedAction) params.set("action", selectedAction);
      if (selectedChapter) params.set("chapterId", selectedChapter);

      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Failed to load audit logs (${res.status})`);
      }
      const data = await res.json();
      setLogs(data.data || []);
      setTotal(data.total || 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error fetching audit logs");
    } finally {
      setLoading(false);
    }
  }, [page, limit, selectedEntity, selectedAction, selectedChapter]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-primary" />
            System Audit Log
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Immutable trace of security, member mutations, seating changes, and administrative actions.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={fetchLogs}
          disabled={loading}
          className="flex items-center gap-1.5 self-start md:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            Filters
          </CardTitle>
          <CardDescription>
            Filter audit trails by entity type, action string, or chapter ID
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Entity Type</label>
              <select
                value={selectedEntity}
                onChange={(e) => {
                  setSelectedEntity(e.target.value);
                  setPage(1);
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">All Entities</option>
                <option value="MEMBER">MEMBER</option>
                <option value="PROFILE">PROFILE</option>
                <option value="SETTINGS">SETTINGS</option>
                <option value="SEATING">SEATING</option>
                <option value="CHAPTER">CHAPTER</option>
                <option value="USER">USER</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Action</label>
              <Input
                placeholder="e.g. MEMBER_UPDATE, ARCHIVE"
                value={selectedAction}
                onChange={(e) => {
                  setSelectedAction(e.target.value);
                  setPage(1);
                }}
                className="h-9 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Chapter ID</label>
              <Input
                placeholder="Filter by Chapter ID"
                value={selectedChapter}
                onChange={(e) => {
                  setSelectedChapter(e.target.value);
                  setPage(1);
                }}
                className="h-9 text-sm"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-semibold">Audit Records</CardTitle>
            <CardDescription>Total logs: {total}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Loading audit logs...
            </div>
          ) : error ? (
            <div className="py-8 text-center text-sm text-destructive font-medium">
              {error}
            </div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No audit log entries found matching criteria.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground uppercase font-semibold">
                    <th className="py-2.5 px-3">Timestamp</th>
                    <th className="py-2.5 px-3">Actor</th>
                    <th className="py-2.5 px-3">Entity</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">IP Address</th>
                    <th className="py-2.5 px-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-xs">
                  {logs.map((log) => {
                    const isExpanded = expandedLogId === log.id;
                    return (
                      <tr key={log.id} className="hover:bg-muted/50 transition-colors">
                        <td className="py-3 px-3 whitespace-nowrap text-muted-foreground font-mono">
                          <span className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" />
                            {new Date(log.createdAt).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-foreground flex items-center gap-1">
                            <User className="h-3 w-3 text-muted-foreground" />
                            {log.actorEmail || log.actorUserId || "System / Anonymous"}
                          </div>
                          {log.actorRole && (
                            <Badge variant="outline" className="text-[10px] mt-0.5">
                              {log.actorRole}
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            {log.entityType}
                          </Badge>
                          {log.chapterId && (
                            <div className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-1">
                              <Building className="h-2.5 w-2.5" />
                              {log.chapterId}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-semibold text-primary font-mono text-[11px] flex items-center gap-1">
                            <Activity className="h-3 w-3" />
                            {log.action}
                          </span>
                          {log.entityId && (
                            <span className="text-[10px] text-muted-foreground block truncate max-w-[140px]">
                              id: {log.entityId}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-muted-foreground font-mono text-[11px]">
                          {log.ipAddress || "—"}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {log.details ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                            >
                              {isExpanded ? "Hide" : "Inspect"}
                            </Button>
                          ) : (
                            <span className="text-muted-foreground text-[11px]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {expandedLogId && (
                <div className="mt-4 p-4 border rounded-md bg-muted/30">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold">
                      Payload Details for Log ID: {expandedLogId}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 text-xs"
                      onClick={() => setExpandedLogId(null)}
                    >
                      Close
                    </Button>
                  </div>
                  <pre className="p-3 rounded bg-card text-[11px] font-mono overflow-x-auto max-h-60 border">
                    {JSON.stringify(
                      logs.find((l) => l.id === expandedLogId)?.details,
                      null,
                      2
                    )}
                  </pre>
                </div>
              )}
            </div>
          )}

          {total > limit && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t text-xs text-muted-foreground">
              <span>
                Showing {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="h-7 text-xs"
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page * limit >= total}
                  onClick={() => setPage((p) => p + 1)}
                  className="h-7 text-xs"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
