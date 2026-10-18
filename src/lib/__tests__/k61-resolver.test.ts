import { describe, expect, it } from 'vitest';
import { CANONICAL_GLOBAL_STATS, resolveEffectiveStatsSlideConfig, statsGroupSchema } from '../central-stats-resolver';

const rows = [{ value: ' 1,000.00 ', label: '<literal> WIDE WWW', icon: 'chapters' }];
describe('K6.1 resolver preservation matrix', () => {
  for (const key of ['slide_28_global_stats', 'slide_29_india_stats', 'slide_28_global_stats__2', 'slide_29_india_stats__clone_1']) {
    for (const central of [rows, null, [{ value: 1, label: 'bad' }]]) {
      const snapshot = { globalStats: central, indiaStats: central, revision: 7 };
      for (const config of [{ hasOverride: true, stats: rows }, { stats: rows }, { stats: CANONICAL_GLOBAL_STATS }]) {
        it(`${key}: preserves legacy override ${JSON.stringify(config)} with central ${JSON.stringify(central)}`, () => {
          const result = resolveEffectiveStatsSlideConfig(key, config, snapshot, 3);
          expect(result.ok).toBe(true);
          if (result.ok) {
            expect(result.source).toBe('CHAPTER');
            expect(result.config.stats).toEqual(config.stats);
            expect(result.sourceRevision).toBe(3);
          }
        });
      }
      for (const config of [null, undefined, {}, { stats: [] }, { stats: null }, { hasOverride: false, stats: 'dormant' }]) {
        it(`${key}: inherits ${JSON.stringify(config)} with central ${JSON.stringify(central)}`, () => {
          const result = resolveEffectiveStatsSlideConfig(key, config, snapshot);
          expect(result.ok).toBe(true);
          if (result.ok) {
            expect(result.source).toBe('CENTRAL');
            expect(result.outcome).toBe(central === rows ? 'C' : central === null ? 'D' : 'F');
          }
        });
      }
      for (const config of [[], 'bad', { stats: 1 }, { hasOverride: 'false' }, { hasOverride: true }, { hasOverride: true, stats: [] }, { stats: [{ label: 'bad', value: 1 }] }, { stats: [...rows, null] }]) {
        it(`${key}: rejects malformed ${JSON.stringify(config)}`, () => {
          expect(resolveEffectiveStatsSlideConfig(key, config, snapshot)).toMatchObject({ ok: false, code: 'STATS_CONFIG_INVALID' });
        });
      }
    }
  }
  it('does not classify load failure as missing', () => {
    expect(resolveEffectiveStatsSlideConfig('slide_28_global_stats', {}, { available: false })).toMatchObject({ ok: false });
    expect(resolveEffectiveStatsSlideConfig('slide_28_global_stats', { stats: rows }, { available: false })).toMatchObject({ ok: true, source: 'CHAPTER' });
  });
  it('preserves readable oversized legacy rows while enforcing whole-group new-write bounds', () => {
    const legacy = Array.from({ length: 12 }, () => ({ value: 'a'.repeat(65), label: 'legacy' }));
    expect(resolveEffectiveStatsSlideConfig('slide_28_global_stats', { stats: legacy }, {}).ok).toBe(true);
    expect(statsGroupSchema.safeParse(legacy).success).toBe(false);
  });
  it.each(['', '  ', '\ud800', '\u0000', '\u200d', '😀'])('rejects unsupported new text %j', value => {
    expect(statsGroupSchema.safeParse([{ value, label: 'Label' }]).success).toBe(false);
  });
  it('accepts exact literal markup, wide glyphs, multiline and rupee text', () => {
    const literal = [{ value: '₹1,000.00', label: 'WWW <b>literal</b>\nNext line', icon: 'chapters' }];
    expect(statsGroupSchema.parse(literal)).toEqual(literal);
  });
});
