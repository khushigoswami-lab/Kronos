import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Radio } from "lucide-react";

const FONT_MONO = "var(--font-mono, 'Geist Mono', monospace)";

interface ScoreRow {
  name: string;
  referrals: number;
  visitors: number;
  status: "green" | "orange" | "red" | "grey";
}

// Illustrative only — not a real chapter's data.
const SAMPLE_ROWS: ScoreRow[] = [
  { name: "Aarav Shah", referrals: 3, visitors: 1, status: "green" },
  { name: "Meera Joshi", referrals: 2, visitors: 0, status: "green" },
  { name: "Devang Patel", referrals: 1, visitors: 0, status: "orange" },
  { name: "Kavya Nair", referrals: 0, visitors: 2, status: "grey" },
  { name: "Rohan Mehta", referrals: 0, visitors: 0, status: "red" },
];

export function WeeklyScorecard() {
  return (
    <div className="mx-auto w-full max-w-sm lg:mx-0">
      <div
        role="img"
        aria-label="Preview of a Kronos weekly scorecard: five sample members, each with a referral count, a visitor count, and a traffic-light status."
      >
        <Card className="overflow-hidden border-border/80 shadow-lg" aria-hidden="true">
          <div className="flex items-center justify-between border-b border-border bg-muted/40 px-5 py-3">
            <div>
              <p
                style={{ fontFamily: FONT_MONO }}
                className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                Kronos · Week 47
              </p>
              <p className="text-sm font-semibold">Wednesday scorecard</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-1 text-[10px] font-medium text-muted-foreground ring-1 ring-border">
              <Radio className="h-3 w-3 text-primary motion-safe:animate-pulse" />
              Sample data
            </span>
          </div>

          <ul className="divide-y divide-border">
            {SAMPLE_ROWS.map((row, i) => (
              <li
                key={row.name}
                style={{ animationDelay: `${i * 90}ms` }}
                className="flex items-center justify-between gap-3 px-5 py-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-500 motion-safe:fill-mode-both"
              >
                <span className="text-sm font-medium">{row.name}</span>
                <span className="flex items-center gap-3">
                  <span
                    style={{ fontFamily: FONT_MONO }}
                    className="text-xs text-muted-foreground"
                  >
                    {row.referrals}
                    <span className="text-[10px]"> ref</span> · {row.visitors}
                    <span className="text-[10px]"> vis</span>
                  </span>
                  <Badge variant={row.status} className="h-2.5 w-2.5 rounded-full p-0" />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground lg:text-left">
        Illustrative sample — the same weekly scoring running live in
        Ahmedabad&apos;s Kronos chapter.
      </p>
    </div>
  );
}
