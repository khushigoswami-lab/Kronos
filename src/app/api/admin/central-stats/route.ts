import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { authorizePlatformAction } from '@/lib/authorization/chapter-action';
import { getPlatformCentralStats } from '@/lib/central-stats';
import { readStatsJson, resolveEffectiveStatsSlideConfig, StatsConfigError, updateCentralStatsSchema } from '@/lib/central-stats-resolver';
import { saveCentralStats } from '@/lib/stats-change-history';

export async function GET() {
  const access = await authorizePlatformAction(await auth(), 'central-stats.read');
  if (!access.ok) return access.response;
  const stats = await getPlatformCentralStats();
  if (stats.available === false) return NextResponse.json({ code: 'STATS_SOURCE_UNAVAILABLE', error: 'Central stats could not be loaded' }, { status: 503 });
  const global = resolveEffectiveStatsSlideConfig('slide_28_global_stats', {}, stats);
  const india = resolveEffectiveStatsSlideConfig('slide_29_india_stats', {}, stats);
  return NextResponse.json({ data: { ...stats, effectiveGlobalStats: global.ok ? global.rows : [], effectiveIndiaStats: india.ok ? india.rows : [],
    diagnostics: [...(global.ok ? global.diagnostics : []), ...(india.ok ? india.diagnostics : [])] } });
}
export async function PATCH(request: NextRequest) {
  const access = await authorizePlatformAction(await auth(), 'central-stats.manage');
  if (!access.ok) return access.response;
  try {
    const parsed = updateCentralStatsSchema.safeParse(await readStatsJson(request));
    if (!parsed.success) throw new StatsConfigError('STATS_CONFIG_INVALID', 422);
    const saved = await saveCentralStats(parsed.data, access.actor.userId);
    return NextResponse.json({ data: saved });
  } catch (error) {
    if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
    return NextResponse.json({ code: 'STATS_SAVE_FAILED', error: 'Central stats could not be saved' }, { status: 500 });
  }
}
