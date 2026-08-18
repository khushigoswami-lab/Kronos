/**
 * PPT generation rate limits — max 5 per day, max 20 per month per chapter.
 */

export const PPT_GENERATION_DAILY_LIMIT = 5;
export const PPT_GENERATION_MONTHLY_LIMIT = 20;

export interface GenerationCounts {
  today: number;
  thisMonth: number;
}

export interface RateLimitCheck {
  allowed: boolean;
  counts: GenerationCounts;
  reason?: string;
}

export function startOfUtcDay(date: Date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function startOfUtcMonth(date: Date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function checkPptGenerationRateLimit(counts: GenerationCounts): RateLimitCheck {
  if (counts.today >= PPT_GENERATION_DAILY_LIMIT) {
    return {
      allowed: false,
      counts,
      reason: `Daily limit reached (${PPT_GENERATION_DAILY_LIMIT} generations per day).`,
    };
  }
  if (counts.thisMonth >= PPT_GENERATION_MONTHLY_LIMIT) {
    return {
      allowed: false,
      counts,
      reason: `Monthly limit reached (${PPT_GENERATION_MONTHLY_LIMIT} generations per month).`,
    };
  }
  return { allowed: true, counts };
}
