// Browser-safe: no database, Node APIs, logging, clocks or mutation.
import { z } from 'zod';

export type CentralStatItem = { value: string; label: string; icon?: string };
export const CANONICAL_GLOBAL_TITLE = 'Global Stats — Last 12 Months';
export const CANONICAL_INDIA_TITLE = 'India Stats — Last 12 Months';
export const CANONICAL_GLOBAL_STATS: readonly CentralStatItem[] = [
  { value: '11,718', label: 'Chapters', icon: 'chapters' },
  { value: '76', label: 'Countries', icon: 'countries' },
  { value: '3,56,436', label: 'Members', icon: 'members' },
  { value: '17.7 Million', label: 'Referrals', icon: 'referrals_gray' },
  { value: '27 Billion', label: 'Business', icon: 'business_gray' },
];
export const CANONICAL_INDIA_STATS: readonly CentralStatItem[] = [
  { value: '1,487', label: 'Chapters', icon: 'chapters' },
  { value: '142', label: 'Cities', icon: 'cities' },
  { value: '72,364', label: 'Indian Members', icon: 'members' },
  { value: '3,83,305', label: 'Referrals', icon: 'referrals' },
  { value: '₹5,371 cr.', label: 'Business', icon: 'business' },
];
export const STATS_ICONS = ['chapters', 'countries', 'members', 'referrals', 'referrals_gray', 'business', 'business_gray', 'cities', 'checkbox', 'gears', 'handshake', 'lightbulb', 'positive', 'relationships', 'trophy'] as const;
export const isStatsSlideKey = (key: string) => /^slide_(28_global|29_india)_stats(?:(?:__\d+)|(?:__clone_\d+))*$/.test(key);
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** C+ deliberately preserves the renderer's existing card path, even for bad containers. */
export function hasStatsCards(slideKey: string, config: unknown): boolean {
  return isStatsSlideKey(slideKey) && object(config) && Object.hasOwn(config, '_cards');
}
export type StatsCardsWarning = {
  code: 'STATS_CARDS_PRESENT'; slideCount: number; cardCount: number;
  slideKey?: never; label?: never;
};
export const STATS_CARDS_NOTICE = 'This slide’s Global/India stats come from the PPT Builder cards. Use Central Values will not change the deck for it.';
export function statsCardsWarning(definitions: readonly { slideKey: string; config: unknown }[]): StatsCardsWarning | null {
  let slideCount = 0, cardCount = 0;
  for (const { slideKey, config } of definitions) {
    if (!hasStatsCards(slideKey, config)) continue;
    slideCount++;
    const cards = (config as Record<string, unknown>)._cards;
    if (Array.isArray(cards)) cardCount += cards.length;
  }
  return slideCount ? { code: 'STATS_CARDS_PRESENT', slideCount, cardCount } : null;
}

// Renderer contract: printable ASCII, Latin-1 letters/symbols, typographic dashes,
// curly quotes, bullet, ellipsis and rupee. No combining/shaping/variation sequences.
// Newlines are literal hard breaks. The renderer checks actual installed face coverage.
const normalizeStatsText = (value: string): string => value.replace(/\r\n?/g, '\n');
export function isSupportedStatsText(value: string): boolean {
  return [...normalizeStatsText(value)].every(c => {
    const n = c.codePointAt(0)!;
    return n === 10 || (n >= 0x20 && n <= 0x7e) || (n >= 0xa0 && n <= 0xff && n !== 0xad) ||
      [0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x20b9].includes(n);
  });
}
const text = (max: number) => z.string().transform(normalizeStatsText).refine(v => [...v].length >= 1 && [...v].length <= max && v.trim().length > 0 && isSupportedStatsText(v), 'Invalid or unsupported stats text');
export const centralStatItemSchema = z.object({ value: text(64), label: text(120), icon: z.enum(STATS_ICONS).optional() }).strict();
export const statsGroupSchema = z.array(centralStatItemSchema).min(1).max(10);
export const statsTitleSchema = text(160);
export const expectedStatsRevisionSchema = z.number().int().min(0).max(2147483646);
export const updateCentralStatsSchema = z.object({
  expectedRevision: expectedStatsRevisionSchema,
  globalStats: statsGroupSchema.optional(), indiaStats: statsGroupSchema.optional(),
}).strict().refine(v => v.globalStats !== undefined || v.indiaStats !== undefined, 'Supply at least one stats group');
export type UpdateCentralStatsInput = z.infer<typeof updateCentralStatsSchema>;
export type PlatformCentralStats = {
  globalStats?: unknown; indiaStats?: unknown; revision?: number; available?: boolean;
  diagnostics?: string[];
};
export type StatsResolution =
  | { ok: true; source: 'CENTRAL' | 'CHAPTER' | 'UNRELATED'; outcome: 'C' | 'D' | 'F' | 'O' | 'UNRELATED'; sourceRevision: number; diagnostics: string[]; config: Record<string, unknown>; title: string; rows: CentralStatItem[] }
  | { ok: false; code: 'STATS_CONFIG_INVALID' | 'STATS_SOURCE_UNAVAILABLE'; status: 422 | 503; diagnostics: string[] };

function readableRows(raw: unknown): raw is Array<Record<string, unknown> & { value: string; label: string }> {
  return Array.isArray(raw) && raw.length > 0 && raw.every(row => object(row) && typeof row.value === 'string' && typeof row.label === 'string');
}
function renderRows(raw: Array<Record<string, unknown> & { value: string; label: string }>, diagnostics: string[]): CentralStatItem[] {
  return raw.map(row => {
    const known = typeof row.icon === 'string' && (STATS_ICONS as readonly string[]).includes(row.icon);
    if (row.icon !== undefined && !known && !diagnostics.includes('STATS_ICON_IGNORED')) diagnostics.push('STATS_ICON_IGNORED');
    return { value: normalizeStatsText(row.value), label: normalizeStatsText(row.label), ...(known ? { icon: row.icon as string } : {}) };
  });
}

export function resolveEffectiveStatsSlideConfig(slideKey: string, chapterConfig: unknown, central: PlatformCentralStats, chapterRevision = 0): StatsResolution {
  if (!isStatsSlideKey(slideKey)) return { ok: true, source: 'UNRELATED', outcome: 'UNRELATED', sourceRevision: chapterRevision, diagnostics: [], config: object(chapterConfig) ? chapterConfig : {}, title: '', rows: [] };
  const global = slideKey.startsWith('slide_28_');
  const defaultTitle = global ? CANONICAL_GLOBAL_TITLE : CANONICAL_INDIA_TITLE;
  const diagnostics: string[] = [];
  const config = object(chapterConfig) ? chapterConfig : {};
  const invalid = (): StatsResolution => ({ ok: false, code: 'STATS_CONFIG_INVALID', status: 422, diagnostics: ['STATS_CONFIG_INVALID'] });
  const explicitCentral = config.hasOverride === false;
  if (!explicitCentral) {
    if (chapterConfig != null && !object(chapterConfig)) return invalid();
    if (Object.hasOwn(config, 'hasOverride') && typeof config.hasOverride !== 'boolean') return invalid();
    if (config.stats != null && !Array.isArray(config.stats)) return invalid();
    if (Array.isArray(config.stats) && config.stats.length && !readableRows(config.stats)) return invalid();
    if (config.hasOverride === true && !readableRows(config.stats)) return invalid();
  }
  if (Object.hasOwn(config, 'title') && config.title != null && typeof config.title !== 'string') return invalid();
  // Empty legacy titles are retained. A missing/null title uses the canonical heading.
  const title = typeof config.title === 'string' ? normalizeStatsText(config.title) : defaultTitle;
  if (!explicitCentral && readableRows(config.stats)) {
    const rows = renderRows(config.stats, diagnostics);
    return { ok: true, source: 'CHAPTER', outcome: 'O', sourceRevision: chapterRevision, diagnostics, title, rows, config: { ...config, hasOverride: true, title, stats: rows } };
  }
  if (central.available === false) return { ok: false, code: 'STATS_SOURCE_UNAVAILABLE', status: 503, diagnostics: ['STATS_SOURCE_UNAVAILABLE'] };
  const group = global ? central.globalStats : central.indiaStats;
  const missing = group == null || (Array.isArray(group) && group.length === 0);
  const valid = readableRows(group);
  const outcome = valid ? 'C' : missing ? 'D' : 'F';
  if (outcome !== 'C') diagnostics.push(outcome === 'D' ? 'STATS_CENTRAL_MISSING' : 'STATS_CENTRAL_MALFORMED');
  const rows = renderRows(valid ? group : [...(global ? CANONICAL_GLOBAL_STATS : CANONICAL_INDIA_STATS)], diagnostics);
  return { ok: true, source: 'CENTRAL', outcome, sourceRevision: central.revision ?? 0, diagnostics, title, rows, config: { ...config, hasOverride: false, title, stats: rows } };
}

export class StatsConfigError extends Error {
  constructor(public readonly code: string, public readonly status: number) { super(code); this.name = 'StatsConfigError'; }
}
export function requireResolvedStats(result: StatsResolution): Record<string, unknown> {
  if (!result.ok) throw new StatsConfigError(result.code, result.status);
  return { ...result.config, _k61_complete_stats: true };
}

export async function readStatsJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 32768) { await reader.cancel(); throw new StatsConfigError('STATS_BODY_TOO_LARGE', 413); }
      chunks.push(value);
    }
  }
  const all = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(all)); }
  catch { throw new StatsConfigError('BAD_JSON', 400); }
}
