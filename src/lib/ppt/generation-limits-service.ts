import { prisma } from "@/lib/prisma";
import {
  checkPptGenerationRateLimit,
  startOfUtcDay,
  startOfUtcMonth,
  type GenerationCounts,
} from "./generation-limits";

export async function getPptGenerationCounts(chapterId: string): Promise<GenerationCounts> {
  const dayStart = startOfUtcDay();
  const monthStart = startOfUtcMonth();

  const [today, thisMonth] = await Promise.all([
    prisma.pptGenerationLog.count({
      where: { chapterId, generatedAt: { gte: dayStart } },
    }),
    prisma.pptGenerationLog.count({
      where: { chapterId, generatedAt: { gte: monthStart } },
    }),
  ]);

  return { today, thisMonth };
}

export async function assertPptGenerationAllowed(chapterId: string): Promise<void> {
  const counts = await getPptGenerationCounts(chapterId);
  const check = checkPptGenerationRateLimit(counts);
  if (!check.allowed) {
    throw new PptGenerationRateLimitError(check.reason ?? "Rate limit exceeded", check.counts);
  }
}

export async function logPptGeneration(chapterId: string, source: string): Promise<void> {
  await prisma.pptGenerationLog.create({
    data: { chapterId, source },
  });
}

export class PptGenerationRateLimitError extends Error {
  counts: GenerationCounts;

  constructor(message: string, counts: GenerationCounts) {
    super(message);
    this.name = "PptGenerationRateLimitError";
    this.counts = counts;
  }
}
