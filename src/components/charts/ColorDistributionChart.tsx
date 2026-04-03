"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ColorDistribution } from "@/hooks/useSummary";
import { COLOR_STATUS_HEX } from "@/lib/constants/colors";

interface ColorDistributionChartProps {
  data: ColorDistribution;
  title?: string;
  height?: number;
}

const COLORS = {
  green: COLOR_STATUS_HEX.green,
  amber: COLOR_STATUS_HEX.amber,
  red: COLOR_STATUS_HEX.red,
  grey: COLOR_STATUS_HEX.grey,
};

const LABELS = {
  green: "Green",
  amber: "Amber",
  red: "Red",
  grey: "Grey",
};

interface ChartDataItem {
  name: string;
  value: number;
  color: string;
  key: keyof ColorDistribution;
  [key: string]: string | number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartDataItem }>;
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const data = payload[0].payload;
  const total = payload[0].payload.value;

  return (
    <div className="bg-popover border border-border rounded-lg shadow-lg p-3">
      <div className="flex items-center gap-2">
        <div
          className="w-3 h-3 rounded-full"
          style={{ backgroundColor: data.color }}
        />
        <span className="font-medium text-sm">{data.name}</span>
      </div>
      <p className="text-sm text-muted-foreground mt-1">
        {total} member{total !== 1 ? "s" : ""}
      </p>
    </div>
  );
}

interface CustomLabelProps {
  cx?: number;
  cy?: number;
  midAngle?: number;
  innerRadius?: number;
  outerRadius?: number;
  percent?: number;
  value?: number;
}

function renderCustomLabel(props: CustomLabelProps) {
  const { cx = 0, cy = 0, midAngle = 0, innerRadius = 0, outerRadius = 0, percent = 0, value = 0 } = props;

  if (percent < 0.05) return null; // Don't show label for very small slices

  const RADIAN = Math.PI / 180;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);

  return (
    <text
      x={x}
      y={y}
      fill="white"
      textAnchor="middle"
      dominantBaseline="central"
      style={{ fontSize: 14, fontWeight: 600, textShadow: "0 1px 2px rgba(0,0,0,0.5)" }}
    >
      {value}
    </text>
  );
}

export function ColorDistributionChart({
  data,
  title = "Member Distribution",
  height = 300,
}: ColorDistributionChartProps) {
  // Prepare chart data, filtering out zero values
  const chartData: ChartDataItem[] = (
    Object.entries(data) as [keyof ColorDistribution, number][]
  )
    .filter(([, value]) => value > 0)
    .map(([key, value]) => ({
      name: LABELS[key],
      value,
      color: COLORS[key],
      key,
    }));

  const total = Object.values(data).reduce((sum, val) => sum + val, 0);

  if (total === 0) {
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
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={100}
              paddingAngle={2}
              dataKey="value"
              label={renderCustomLabel}
              labelLine={false}
              animationBegin={0}
              animationDuration={800}
            >
              {chartData.map((entry, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill={entry.color}
                  stroke="var(--background)"
                  strokeWidth={2}
                />
              ))}
            </Pie>

            <Tooltip content={<CustomTooltip />} />

            <Legend
              verticalAlign="bottom"
              height={36}
              formatter={(value, entry) => {
                const item = chartData.find((d) => d.name === value);
                if (!item) return value;
                const percentage = Math.round((item.value / total) * 100);
                return (
                  <span className="text-sm">
                    {value}: {item.value} ({percentage}%)
                  </span>
                );
              }}
            />

            {/* Center text */}
            <text
              x="50%"
              y="45%"
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-foreground"
              style={{ fontSize: 28, fontWeight: 700 }}
            >
              {total}
            </text>
            <text
              x="50%"
              y="55%"
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-muted-foreground"
              style={{ fontSize: 12 }}
            >
              Members
            </text>
          </PieChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
