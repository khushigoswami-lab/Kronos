"use client";

import type { ImportResult } from "@/types/import";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";

interface ImportResultsProps {
  result: ImportResult;
  onReset: () => void;
}

export function ImportResults({ result, onReset }: ImportResultsProps) {
  const isSuccess = result.success && result.errors.length === 0;

  return (
    <div className="space-y-6">
      {/* Status header */}
      <div
        className={`p-6 rounded-lg text-center ${
          isSuccess ? "bg-status-success border border-status-success-border" : "bg-status-warning border border-status-warning-border"
        }`}
      >
        {isSuccess ? (
          <>
            <svg
              className="mx-auto h-12 w-12 text-status-success-text"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <h3 className="mt-4 text-lg font-medium text-status-success-text">
              Import Successful
            </h3>
            <p className="text-sm text-status-success-text">
              Your data has been imported and scores have been recalculated.
            </p>
          </>
        ) : (
          <>
            <svg
              className="mx-auto h-12 w-12 text-status-warning-text"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <h3 className="mt-4 text-lg font-medium text-status-warning-text">
              Import Completed with Warnings
            </h3>
            <p className="text-sm text-status-warning-text">
              Some data could not be imported. See details below.
            </p>
          </>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Report Month"
          value={result.reportMonth}
          icon="calendar"
        />
        <StatCard
          label="Members Processed"
          value={result.membersProcessed}
          icon="users"
        />
        <StatCard
          label="Members Matched"
          value={result.membersMatched}
          variant="success"
          icon="check"
        />
        <StatCard
          label="Unmatched"
          value={result.membersUnmatched}
          variant={result.membersUnmatched > 0 ? "warning" : "default"}
          icon="x"
        />
      </div>

      {/* Data imported breakdown */}
      <div className="p-4 bg-muted/50 rounded-lg">
        <h4 className="font-medium mb-3">Data Imported</h4>
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <div className="text-2xl font-bold">
              {result.dataImported.fromPalms}
            </div>
            <div className="text-sm text-muted-foreground">From PALMS</div>
          </div>
          <div>
            <div className="text-2xl font-bold">
              {result.dataImported.fromSlips}
            </div>
            <div className="text-sm text-muted-foreground">
              Supplemented from Slips
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold">
              {result.dataImported.sponsorsUpdated}
            </div>
            <div className="text-sm text-muted-foreground">
              Sponsors Updated
            </div>
          </div>
        </div>
      </div>

      {/* Unmatched names */}
      {result.unmatchedNames.length > 0 && (
        <div className="p-4 border border-status-warning-border bg-status-warning rounded-lg">
          <h4 className="font-medium text-status-warning-text mb-2">
            Unmatched Members ({result.unmatchedNames.length})
          </h4>
          <p className="text-sm text-status-warning-text mb-3">
            These names could not be matched to existing members. Please add
            them as new members or correct their names in the source file.
          </p>
          <div className="flex flex-wrap gap-2">
            {result.unmatchedNames.map((name, i) => (
              <Badge key={i} variant="outline" className="bg-card">
                {name}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Errors */}
      {result.errors.length > 0 && (
        <div className="p-4 border border-status-error-border bg-status-error rounded-lg">
          <h4 className="font-medium text-status-error-text mb-2">Errors</h4>
          <ul className="list-disc list-inside text-sm text-status-error-text">
            {result.errors.map((error, i) => (
              <li key={i}>{error}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Actions */}
      <div className="flex justify-between pt-4 border-t">
        <Button variant="outline" onClick={onReset}>
          Import More Data
        </Button>
        <Link href="/traffic-lights">
          <Button>View Traffic Lights</Button>
        </Link>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  variant = "default",
  icon,
}: {
  label: string;
  value: string | number;
  variant?: "default" | "success" | "warning";
  icon: string;
}) {
  const variantClasses = {
    default: "bg-muted/50",
    success: "bg-status-success border border-status-success-border",
    warning: "bg-status-warning border border-status-warning-border",
  };

  return (
    <div className={`p-4 rounded-lg ${variantClasses[variant]}`}>
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-sm text-muted-foreground">{label}</div>
    </div>
  );
}
