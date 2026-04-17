import { topByMetric as _topByMetric } from "./top-by-metric.mjs";

export interface MetricRow<M> { memberId: string; value: number; member: M; }

export function topByMetric<M>(rows: MetricRow<M>[]): MetricRow<M>[] {
  return _topByMetric(rows) as MetricRow<M>[];
}
