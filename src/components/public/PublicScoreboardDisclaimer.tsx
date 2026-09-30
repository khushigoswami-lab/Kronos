import { Info } from "lucide-react";

const PROJECTED_TEXT =
  "Scores are forecasted at current run-rate pace assuming 100% attendance in future meetings. Oldest month in the rolling 6-month window has been dropped.";

const LIVE_TEXT =
  "Attendance for the next meeting is assumed as present. If marked absent, your score may decrease.";

export function PublicScoreboardDisclaimer({ isProjected }: { isProjected: boolean }) {
  return (
    <div
      className="flex items-start gap-2.5 text-xs text-muted-foreground leading-relaxed"
      role="note"
    >
      <Info className="w-4 h-4 shrink-0 text-muted-foreground/80 mt-0.5" aria-hidden />
      <p>
        {isProjected ? (
          <>
            <strong className="text-foreground font-semibold">Projected Analysis:</strong>{" "}
            {PROJECTED_TEXT}
          </>
        ) : (
          LIVE_TEXT
        )}
      </p>
    </div>
  );
}
