// Server-only loading. Client components import central-stats-resolver directly.
import { prisma } from '@/lib/prisma';
import type { PlatformCentralStats } from './central-stats-resolver';
export * from './central-stats-resolver';

export async function getPlatformCentralStats(): Promise<PlatformCentralStats> {
  try {
    const settings = await prisma.platformSettings.findUnique({
      where: { id: 'singleton' },
      select: { centralGlobalStats: true, centralIndiaStats: true, centralStatsVersion: true },
    });
    return { globalStats: settings?.centralGlobalStats ?? null, indiaStats: settings?.centralIndiaStats ?? null,
      revision: settings?.centralStatsVersion ?? 0, available: true };
  } catch {
    return { available: false };
  }
}
