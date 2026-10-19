import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatformCentralStats, requireResolvedStats, resolveEffectiveStatsSlideConfig, CANONICAL_INDIA_TITLE } from '../central-stats';
import { prisma } from '@/lib/prisma';
vi.mock('@/lib/prisma', () => ({ prisma: { platformSettings: { findUnique: vi.fn() } } }));
const rows = [{ value: '12,000', label: 'Chapters', icon: 'chapters' }];
describe('server central loading and discriminated resolver contract', () => {
  beforeEach(() => vi.clearAllMocks());
  it('retains missing central fields for resolver classification', async () => {
    vi.mocked(prisma.platformSettings.findUnique).mockResolvedValue(null);
    expect(await getPlatformCentralStats()).toMatchObject({ globalStats: null, indiaStats: null, revision: 0, available: true });
  });
  it('loads raw groups and current revision without partial filtering', async () => {
    vi.mocked(prisma.platformSettings.findUnique).mockResolvedValue({ centralGlobalStats: rows, centralIndiaStats: [null], centralStatsVersion: 9 } as never);
    expect(await getPlatformCentralStats()).toEqual({ globalStats: rows, indiaStats: [null], revision: 9, available: true });
  });
  it('reports a failed load separately from missing settings', async () => {
    vi.mocked(prisma.platformSettings.findUnique).mockRejectedValue(new Error('fixture outage'));
    expect(await getPlatformCentralStats()).toEqual({ available: false });
  });
  it('uses current central rows and an exact supplied chapter title', () => {
    const result = requireResolvedStats(resolveEffectiveStatsSlideConfig('slide_28_global_stats', { title: ' Custom Title ' }, { globalStats: rows }));
    expect(result).toMatchObject({ hasOverride: false, title: ' Custom Title ', stats: rows });
  });
  it('uses the canonical title only when absent', () => {
    const result = requireResolvedStats(resolveEffectiveStatsSlideConfig('slide_29_india_stats', {}, { indiaStats: rows }));
    expect(result.title).toBe(CANONICAL_INDIA_TITLE);
  });
  it('retains flagless rows and warns rather than discarding text for an unknown icon', () => {
    const result = resolveEffectiveStatsSlideConfig('slide_28_global_stats', { stats: [{ value: '9,999', label: 'Custom', icon: 'unknown' }] }, { globalStats: rows });
    expect(result).toMatchObject({ ok: true, source: 'CHAPTER', rows: [{ value: '9,999', label: 'Custom' }], diagnostics: ['STATS_ICON_IGNORED'] });
  });
  it('rejects explicit true with an empty override', () => {
    expect(resolveEffectiveStatsSlideConfig('slide_28_global_stats', { hasOverride: true, stats: [] }, { globalStats: rows })).toMatchObject({ ok: false, code: 'STATS_CONFIG_INVALID' });
  });
  it('keeps unrelated configs outside the stats contract', () => {
    const config = { some: 'value' };
    const result = resolveEffectiveStatsSlideConfig('slide_01_welcome',config,{});
    expect(result.ok && result.config).toBe(config);
  });
});
