"use client";

import { useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
} from "recharts";
import { useTheme } from "next-themes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MetricAverage } from "@/hooks/useSummary";
import { TRAFFIC_LIGHT_COLORS, getCssVar, getChartColors } from "@/lib/constants/colors";

interface MetricBreakdownChartProps {
  data: Record<string, MetricAverage>;
  title?: string;
  height?: number;
}

const METRIC_LABELS: Record<string, string> = {
  attendance: "Attendance",
  oneToOne: "1-2-1s",
  ceu: "CEUs",
  referral: "Referrals",
  tyfcb: "TYFCB",
  visitor: "Visitors",
  sponsor: "Sponsors",
};

// Get color based on percentage using 4-color system
function getColorForPercent(percent: number): string {
  if (percent >= 70) return TRAFFIC_LIGHT_COLORS.GREEN;
  if (percent >= 50) return TRAFFIC_LIGHT_COLORS.AMBER;
  return TRAFFIC_LIGHT_COLORS.RED;
}

interface ChartDataItem {
  name: string;
  key: string;
  percent: number;
  average: number;
  maxPossible: number;
  color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartDataItem }>;
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const data = payload[0].payload;

  return (
    <div className="bg-popover border border-border rounded-lg shadow-lg p-3">
      <p className="font-medium text-sm">{data.name}</p>
      <p className="text-sm text-muted-foreground">
        Achievement: <span className="font-medium text-foreground">{data.percent.toFixed(1)}%</span>
      </p>
      <p className="text-sm text-muted-foreground">
        Score: <span className="font-medium text-foreground">
          {data.average.toFixed(1)} / {data.maxPossible}
        </span>
      </p>
    </div>
  );
}

export function MetricBreakdownChart({
  data,
  title = "Performance by Metric",
  height = 300,
}: MetricBreakdownChartProps) {
  const { resolvedTheme } = useTheme();

  const chartColors = useMemo(() => getChartColors(), [resolvedTheme]);
  const labelColor = useMemo(() => getCssVar("--chart-text", "#656565"), [resolvedTheme]);

  // Prepare chart data
  const chartData: ChartDataItem[] = Object.entries(data)
    .map(([key, value]) => ({
      name: METRIC_LABELS[key] || key,
      key,
      percent: value.percentOfMax,
      average: value.average,
      maxPossible: value.maxPossible,
      color: getColorForPercent(value.percentOfMax),
    }))
    .sort((a, b) => a.percent - b.percent); // Sort by performance (worst first)

  if (chartData.length === 0) {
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={height}>
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 5, right: 60, left: 80, bottom: 5 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} horizontal={false} />

            <XAxis
              type="number"
              domain={[0, 100]}
              tick={{ fontSize: 12, fill: chartColors.text }}
              tickLine={false}
              axisLine={{ stroke: chartColors.grid }}
              tickFormatter={(value) => `${value}%`}
            />

            <YAxis
              type="category"
              dataKey="name"
              tick={{ fontSize: 12, fill: chartColors.text }}
              tickLine={false}
              axisLine={{ stroke: chartColors.grid }}
              width={75}
            />

            <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(0,0,0,0.05)" }} />

            <Bar
              dataKey="percent"
              radius={[0, 4, 4, 0]}
              barSize={24}
              animationDuration={800}
            >
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
              <LabelList
                dataKey="percent"
                position="right"
                formatter={(value) => `${Number(value).toFixed(0)}%`}
                style={{ fontSize: 12, fontWeight: 500, fill: labelColor }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
