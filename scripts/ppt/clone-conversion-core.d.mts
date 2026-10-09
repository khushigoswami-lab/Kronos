export type ConversionOptions = { includeGroups?: string[]; original?: Record<string, string> };
export type ConversionCandidate = { copyId: string; copyKey: string; label: string; rootId: string | null; rootKey: string | null; group: string; status: string; differences: { field: string; original: unknown; copy: unknown }[]; expectedDifferences: { field: string; original: unknown; copy: unknown }[] };
export type ConversionPlan = { groups: { name: string; label: string; expectedCount: string; count: number; reportOnly: boolean; original: { id: string; slideKey: string; label: string } | null }[]; candidates: ConversionCandidate[]; payloadMethod: string; options: Required<ConversionOptions> };
export const COPY_GROUPS: { name: string; label: string; expectedCount: string; keys: string[]; reportOnly?: boolean }[];
export function canonicalJson(value: unknown): string;
export function canonicalHash(value: unknown): string;
export function buildConversionPlan(state: unknown, catalog: unknown, options?: ConversionOptions): ConversionPlan;
export function conversionMarkdown(report: unknown): string;
export function parseConversionArgs(argv: string[]): ConversionOptions & { mode: string; chapter: string; rollback?: string; reportFile?: string; output?: string; backup?: string };
