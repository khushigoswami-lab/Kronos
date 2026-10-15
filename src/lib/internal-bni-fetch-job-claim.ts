import { Prisma, type BniReportType, type Prisma as PrismaTypes } from "@prisma/client";
import { canonicalJsonSha256 } from "@/lib/profile-preservation";
import { prisma } from "@/lib/prisma";

const RECEIPT_NAMESPACE = "bniWorkerSubmissionReceipts";
// One bounded diagnostic receipt per job; it never reserves an import slot.
const SPONSOR_DIAGNOSTIC_NAMESPACE = "bniWorkerSponsorDiagnosticReceipts";
const RECEIPT_VERSION = 1;

type TxClient = PrismaTypes.TransactionClient;
export type InternalBniSubmissionReportType = BniReportType | "PROFILE_SYNC";

export type ClaimedBniSubmissionJob = {
  id: string;
  chapterId: string;
  status: string;
  lockedBy: string | null;
  lockedAt: Date | null;
  attempts: number;
  reportTypes: BniReportType[];
  reportMonth: string | null;
  triggeredBy: string;
  resultData: unknown;
};

export type ClaimedBniSubmissionInput = {
  jobId: string;
  workerId: string;
  /** Original UPDATE RETURNING identity, never reconstructed from the current job. */
  claim?: unknown;
  reportType: InternalBniSubmissionReportType;
  expectedReportTypes: readonly BniReportType[];
  payload: unknown;
  /** Compatibility cross-check only; the persisted job remains authoritative. */
  requestedChapterId?: string;
  /** Capture-only SPONSOR path. Even a matching diagnostic requires a live claim. */
  sponsorDiagnosticOnly?: true;
};

export class InternalBniSubmissionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
  }
}

export class InternalBniSubmissionConflictError extends InternalBniSubmissionError {
  constructor(message: string) {
    super(message, 409);
  }
}

type StoredReceipt = {
  v: number;
  payloadHash: string;
  result: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function resultDataRecord(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return {};
  if (!isRecord(value)) {
    throw new InternalBniSubmissionConflictError(
      "Job result data is not a namespace object and cannot safely store a submission receipt.",
    );
  }
  return value;
}

function receiptFor(
  resultData: Record<string, unknown>,
  reportType: InternalBniSubmissionReportType,
  namespaceKey = RECEIPT_NAMESPACE,
): StoredReceipt | null {
  const namespace = resultData[namespaceKey];
  if (namespace === undefined) return null;
  if (!isRecord(namespace)) {
    throw new InternalBniSubmissionConflictError("Stored submission receipt namespace is malformed.");
  }
  const receipt = namespace[reportType];
  if (receipt === undefined) return null;
  if (
    !isRecord(receipt) ||
    receipt.v !== RECEIPT_VERSION ||
    typeof receipt.payloadHash !== "string" ||
    !isRecord(receipt.result)
  ) {
    throw new InternalBniSubmissionConflictError("Stored submission receipt is malformed.");
  }
  return receipt as StoredReceipt;
}

function receiptResultData(
  previous: Record<string, unknown>,
  reportType: InternalBniSubmissionReportType,
  payloadHash: string,
  result: Record<string, unknown>,
  namespaceKey = RECEIPT_NAMESPACE,
): Prisma.InputJsonValue {
  const previousNamespace = previous[namespaceKey];
  if (previousNamespace !== undefined && !isRecord(previousNamespace)) {
    throw new InternalBniSubmissionConflictError("Stored submission receipt namespace is malformed.");
  }

  return {
    ...previous,
    [namespaceKey]: {
      ...(previousNamespace ?? {}),
      [reportType]: {
        v: RECEIPT_VERSION,
        payloadHash,
        result,
      },
    },
  } as Prisma.InputJsonValue;
}

function validateNewClaim(
  job: ClaimedBniSubmissionJob,
  input: ClaimedBniSubmissionInput,
): void {
  const claim = input.claim;
  // Transport metadata is deliberately outside payloadHash. Normal accepted
  // receipts replay first; every new write and every diagnostic needs this fence.
  if (!isRecord(claim) || claim.id !== input.jobId || claim.lockedBy !== input.workerId ||
    !Number.isSafeInteger(claim.attempts) || (claim.attempts as number) < 1 ||
    !Number.isSafeInteger(claim.lockedAtMs) || (claim.lockedAtMs as number) <= 0 ||
    (claim.lockedAtMs as number) > 8640000000000000 ||
    claim.attempts !== job.attempts || claim.lockedAtMs !== job.lockedAt?.getTime()) {
    throw new InternalBniSubmissionConflictError(
      "The original worker claim tuple is missing, malformed or no longer current.",
    );
  }
  if (job.status !== "PROCESSING" || !job.lockedAt || job.lockedBy !== input.workerId) {
    throw new InternalBniSubmissionConflictError(
      "The worker no longer owns the persisted processing claim for this job.",
    );
  }
  // Match the worker's default lease window. Deployments that intentionally
  // change LOCK_TIMEOUT_MS share the same environment with this internal API.
  const configuredTimeout = Number.parseInt(process.env.LOCK_TIMEOUT_MS ?? "300000", 10);
  const lockTimeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? configuredTimeout
    : 300000;
  if (Date.now() - job.lockedAt.getTime() > lockTimeoutMs) {
    throw new InternalBniSubmissionConflictError(
      "The worker processing claim has expired and cannot submit writes.",
    );
  }
  for (const expected of input.expectedReportTypes) {
    if (!job.reportTypes.includes(expected)) {
      throw new InternalBniSubmissionConflictError(
        `The claimed job is not authorized to submit ${expected}.`,
      );
    }
  }
}

/**
 * Serializes one worker report mutation behind the persisted BniFetchJob claim.
 * The body can cross-check a chapter, but the claimed job is the sole chapter
 * authority. A same logical report + canonical payload safely replays its
 * durable result even after worker completion has cleared the lease.
 */
export async function withClaimedBniSubmission<T extends Record<string, unknown>>(
  input: ClaimedBniSubmissionInput,
  apply: (context: { tx: TxClient; job: ClaimedBniSubmissionJob }) => Promise<T>,
): Promise<{ chapterId: string; result: T; replayed: boolean }> {
  const diagnostic = input.sponsorDiagnosticOnly === true;
  if (diagnostic && (input.reportType !== "SPONSOR" ||
    input.expectedReportTypes.length !== 1 || input.expectedReportTypes[0] !== "SPONSOR")) {
    throw new InternalBniSubmissionConflictError("Diagnostic capture is authorized only for SPONSOR.");
  }
  const namespace = diagnostic ? SPONSOR_DIAGNOSTIC_NAMESPACE : RECEIPT_NAMESPACE;
  const payloadHash = canonicalJsonSha256({
    v: RECEIPT_VERSION,
    reportType: input.reportType,
    payload: input.payload,
  });

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT 1 FROM "BniFetchJob" WHERE "id" = ${input.jobId} FOR UPDATE`,
    );
    const job = await tx.bniFetchJob.findUnique({
      where: { id: input.jobId },
      select: {
        id: true,
        chapterId: true,
        status: true,
        lockedBy: true,
        lockedAt: true,
        attempts: true,
        reportTypes: true,
        reportMonth: true,
        triggeredBy: true,
        resultData: true,
      },
    }) as ClaimedBniSubmissionJob | null;
    if (!job) {
      throw new InternalBniSubmissionError("Job not found.", 404);
    }
    if (input.requestedChapterId && input.requestedChapterId !== job.chapterId) {
      throw new InternalBniSubmissionConflictError(
        "The submitted chapter does not match the persisted job chapter.",
      );
    }

    const previousResultData = resultDataRecord(job.resultData);
    // Diagnostics carry no accepted-import replay authority after claim loss.
    if (diagnostic) validateNewClaim(job, input);
    const previous = receiptFor(previousResultData, input.reportType, namespace);
    if (previous) {
      if (previous.payloadHash !== payloadHash) {
        throw new InternalBniSubmissionConflictError(
          "This job report has already been accepted with a different canonical payload.",
        );
      }
      return {
        chapterId: job.chapterId,
        result: previous.result as T,
        replayed: true,
      };
    }

    validateNewClaim(job, input);
    const result = await apply({ tx, job });

    if (diagnostic) {
      // Capture may await filesystem I/O. Recheck expiry, then bind the final
      // write to the exact owner, lease and attempt read under the row lock.
      validateNewClaim(job, input);
      const updated = await tx.bniFetchJob.updateMany({
        where: { id: job.id, status: "PROCESSING", lockedBy: input.workerId, lockedAt: job.lockedAt, attempts: job.attempts },
        data: { resultData: receiptResultData(previousResultData, input.reportType, payloadHash, result, namespace) },
      });
      if (updated.count !== 1) {
        throw new InternalBniSubmissionConflictError("The processing claim changed during diagnostic capture.");
      }
      return { chapterId: job.chapterId, result, replayed: false };
    }

    await tx.bniFetchJob.update({
      where: { id: job.id },
      data: {
        resultData: receiptResultData(previousResultData, input.reportType, payloadHash, result),
      },
    });
    return { chapterId: job.chapterId, result, replayed: false };
  });
}

export function isInternalBniSubmissionError(error: unknown): error is InternalBniSubmissionError {
  return error instanceof InternalBniSubmissionError;
}
