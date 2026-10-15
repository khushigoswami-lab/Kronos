import { vi } from 'vitest';
import type { Prisma, BniFetchJob } from '@prisma/client';
import type { ClaimedJob, ClaimUpdate, ResultDataBuilder } from '../../queue/poller';
class LostClaimError extends Error { constructor(id: string) { super('Claim lost or expired for job '+id); this.name='LostClaimError'; } }

/** Unit boundary for processor tests. SQL fencing/rollback is covered by the
 * real-helper suites; these mocks execute the new transactional callbacks. */
export function mockClaimApi(db: Prisma.TransactionClient) {
  const writes = vi.fn(async (write: { claim: ClaimedJob['claim']; data: ClaimUpdate }) => { void write; });
  const withClaimedJob = vi.fn(async (job: ClaimedJob, build: (row: BniFetchJob, tx: Prisma.TransactionClient) => ClaimUpdate | Promise<ClaimUpdate>) => {
    if (!job.claim) throw new LostClaimError(job.id);
    const persisted = await db.bniFetchJob?.findUnique?.({where:{id:job.id}});
    if (persisted === null) throw new LostClaimError(job.id);
    const data = await build({ ...job, ...persisted }, db);
    if (Object.keys(data).length) await writes({claim:job.claim,data});
  });
  const completeJob = vi.fn(async (job: ClaimedJob, success: boolean, build?: ResultDataBuilder, error?: string) => {
    await withClaimedJob(job, async (current,tx) => ({ status:success?'COMPLETED':'FAILED',
      resultData:build ? (await build(current.resultData,tx)) ?? null : undefined, lastError:error??null, lockedAt:null,lockedBy:null }));
  });
  const rescheduleJob = vi.fn(async (job: ClaimedJob, _delay: number, _error?: string, transition?: (tx:Prisma.TransactionClient)=>Promise<void>) => {
    await withClaimedJob(job, async (_current,tx)=>{ await transition?.(tx); return {status:'PENDING',lockedAt:null,lockedBy:null}; });
  });
  return {withClaimedJob,completeJob,rescheduleJob,writes,LostClaimError};
}
