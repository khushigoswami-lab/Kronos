"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Area,
  ComposedChart,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MonthlyAverage } from "@/hooks/useSummary";
import { TRAFFIC_LIGHT_COLORS } from "@/lib/constants/colors";

interface ScoreTrendChartProps {
  data: MonthlyAverage[];
  title?: string;
  showThresholds?: boolean;
  height?: number;
}

// Format month string to display format (e.g., "2024-01" -> "Jan")
function formatMonth(monthStr: string): string {
  const [year, month] = monthStr.split("-");
  const date = new Date(parseInt(year), parseInt(month) - 1, 1);
  return date.toLocaleDateString("en-US", { month: "short" });
}

// Format month for tooltip (e.g., "2024-01" -> "January 2024")
function formatMonthFull(monthStr: string): string {
  const [year, month] = monthStr.split("-");
  const date = new Date(parseInt(year), parseInt(month) - 1, 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MonthlyAverage }>;
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const data = payload[0].payload;

  return (
    <div className="bg-popover border border-border rounded-lg shadow-lg p-3">
      <p className="font-medium text-sm">{formatMonthFull(data.month)}</p>
      <p className="text-sm text-muted-foreground">
        Average: <span className="font-medium text-foreground">{data.average.toFixed(1)}</span>
      </p>
      <p className="text-sm text-muted-foreground">
        Members: <span className="font-medium text-foreground">{data.memberCount}</span>
      </p>
    </div>
  );
}

export function ScoreTrendChart({
  data,
  title = "Score Trend",
  showThresholds = true,
  height = 300,
}: ScoreTrendChartProps) {
  if (!data || data.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className="flex items-center justify-center text-muted-foreground"
            style={{ height }}
          >
            No data available
          </div>
        </CardContent>
      </Card>
    );
  }

  // Prepare data with formatted labels
  const chartData = data.map((d) => ({
    ...d,
    label: formatMonth(d.month),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={height}>
          <ComposedChart data={chartData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
            <defs>
              <linearGradient id="colorAverage" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />

            <XAxis
              dataKey="label"
              tick={{ fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: "#e5e7eb" }}
            />

            <YAxis
              domain={[0, 100]}
              tick={{ fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: "#e5e7eb" }}
              width={40}
            />

            <Tooltip content={<CustomTooltip />} />

            {showThresholds && (
              <>
                <ReferenceLine
                  y={70}
                  stroke={TRAFFIC_LIGHT_COLORS.GREEN}
                  strokeDasharray="5 5"
                  label={{ value: "Green", position: "right", fontSize: 10, fill: TRAFFIC_LIGHT_COLORS.GREEN }}
                />
                <ReferenceLine
                  y={50}
                  stroke={TRAFFIC_LIGHT_COLORS.AMBER}
                  strokeDasharray="5 5"
                  label={{ value: "Amber", position: "right", fontSize: 10, fill: TRAFFIC_LIGHT_COLORS.AMBER }}
                />
                <ReferenceLine
                  y={30}
                  stroke={TRAFFIC_LIGHT_COLORS.RED}
                  strokeDasharray="5 5"
                  label={{ value: "Red", position: "right", fontSize: 10, fill: TRAFFIC_LIGHT_COLORS.RED }}
                />
              </>
            )}

            <Area
              type="monotone"
              dataKey="average"
              fill="url(#colorAverage)"
              stroke="transparent"
            />

            <Line
              type="monotone"
              dataKey="average"
              stroke="#3b82f6"
              strokeWidth={3}
              dot={{ fill: "#3b82f6", strokeWidth: 2, r: 4 }}
              activeDot={{ r: 6, fill: "#3b82f6", stroke: "#fff", strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
