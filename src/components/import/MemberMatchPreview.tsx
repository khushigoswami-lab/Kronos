"use client";

import type { MatchResult, MemberMatch } from "@/types/import";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

interface MemberMatchPreviewProps {
  matchResult: MatchResult;
}

export function MemberMatchPreview({ matchResult }: MemberMatchPreviewProps) {
  const { matched, unmatched, matchRate } = matchResult;

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="flex items-center gap-4 p-4 bg-muted/50 rounded-lg">
        <div className="flex-1">
          <div className="text-2xl font-bold">{matchRate}%</div>
          <div className="text-sm text-muted-foreground">Match Rate</div>
        </div>
        <div className="flex-1 text-center">
          <div className="text-2xl font-bold text-status-success-text">
            {matched.length}
          </div>
          <div className="text-sm text-muted-foreground">Matched</div>
        </div>
        <div className="flex-1 text-center">
          <div className="text-2xl font-bold text-status-error-text">
            {unmatched.length}
          </div>
          <div className="text-sm text-muted-foreground">Unmatched</div>
        </div>
      </div>

      {/* Unmatched members warning */}
      {unmatched.length > 0 && (
        <div className="p-4 border border-status-warning-border bg-status-warning rounded-lg">
          <h4 className="font-medium text-status-warning-text mb-2">
            Unmatched Members ({unmatched.length})
          </h4>
          <p className="text-sm text-status-warning-text mb-3">
            The following names could not be matched to existing members. Their
            data will not be imported.
          </p>
          <div className="space-y-2">
            {unmatched.slice(0, 10).map((match, index) => (
              <UnmatchedRow key={index} match={match} />
            ))}
            {unmatched.length > 10 && (
              <p className="text-sm text-status-warning-text">
                ...and {unmatched.length - 10} more
              </p>
            )}
          </div>
        </div>
      )}

      {/* Matched members table */}
      <div>
        <h4 className="font-medium mb-2">Matched Members (Sample)</h4>
        <div className="border rounded-lg overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Import Name</TableHead>
                <TableHead>Matched To</TableHead>
                <TableHead>Confidence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {matched.slice(0, 10).map((match, index) => (
                <TableRow key={index}>
                  <TableCell className="font-medium">
                    {match.inputName}
                  </TableCell>
                  <TableCell>{match.memberName}</TableCell>
                  <TableCell>
                    <ConfidenceBadge confidence={match.confidence} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {matched.length > 10 && (
          <p className="text-sm text-muted-foreground mt-2">
            Showing 10 of {matched.length} matched members
          </p>
        )}
      </div>
    </div>
  );
}

function UnmatchedRow({ match }: { match: MemberMatch }) {
  return (
    <div className="flex items-center justify-between p-2 bg-card rounded border">
      <span className="font-medium">{match.inputName}</span>
      {match.suggestions && match.suggestions.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Similar:</span>
          {match.suggestions.slice(0, 2).map((suggestion, i) => (
            <Badge key={i} variant="outline" className="text-xs">
              {suggestion.memberName} ({suggestion.score}%)
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

function ConfidenceBadge({
  confidence,
}: {
  confidence: "exact" | "fuzzy" | "no_match";
}) {
  switch (confidence) {
    case "exact":
      return (
        <Badge className="bg-status-success text-status-success-text hover:bg-status-success">
          Exact
        </Badge>
      );
    case "fuzzy":
      return (
        <Badge className="bg-status-warning text-status-warning-text hover:bg-status-warning">
          Fuzzy
        </Badge>
      );
    default:
      return (
        <Badge className="bg-status-error text-status-error-text hover:bg-status-error">
          No Match
        </Badge>
      );
  }
}
