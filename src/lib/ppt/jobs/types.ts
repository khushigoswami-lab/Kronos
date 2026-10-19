export type PptJobState =
  | "QUEUED"
  | "RUNNING"
  | "READY"
  | "FAILED"
  | "EXPIRED";

export interface PptExternalAttachment {
  memberName: `presentations/${string}.pptx`;
  sourcePath: string;
  size: number;
  mtimeNs: string;
}

export interface PptJobRequest {
  fingerprint: string;
  chapterId: string;
  downloadFilename: string;
  payload: Record<string, unknown>;
  attachments: PptExternalAttachment[];
  contractVersion: number;
}

export interface PptJobError {
  code: string;
  message: string;
  diagnosticId: string;
}

export interface PptChampionWarning {
  code: "CHAMPION_PAGE_CAP_EXCEEDED";
  slideKey: string;
  configuredCap: number;
  requiredPages: number;
}

export type PptSlideWarningCode =
  | "SLIDE_OMITTED"
  | "SLIDE_SKIPPED_MISSING_MEDIA"
  | "SLIDE_NOT_IN_DECK_ORDER"
  | "ATTACHMENT_MISSING"
  | "MEMBERSHIP_TENURE_BLOCKED";

export interface PptSlideWarning {
  code: PptSlideWarningCode;
  slideKey: string;
  label: string;
  reason: string;
  cutoffDate?: string;
}

export interface PptFutureWarning {
  code: string;
  slideKey?: string;
  label?: string;
}

export type PptJobWarning = PptChampionWarning | PptSlideWarning | PptFutureWarning | import('@/lib/central-stats-resolver').StatsCardsWarning;

export interface PptJobStatus {
  jobId: string;
  chapterId: string;
  status: PptJobState;
  phase: string;
  queuePosition: number | null;
  slidesCount: number | null;
  slideKeys: Array<string | null>;
  filename: string | null;
  artifactSize: number | null;
  etag: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiresAt: string | null;
  error: PptJobError | null;
  /**
   * Older PPT services do not emit this field. The parser normalizes an
   * omitted field to `[]`; optional typing keeps existing typed fixtures and
   * callers source-compatible while services roll forward.
   */
  warnings?: PptJobWarning[];
}

export interface PptJobAdmission extends PptJobStatus {
  deduplicated: boolean;
}

export interface PptJobSubmission extends PptJobAdmission {
  statusUrl: string;
  downloadUrl: string;
}

const PPT_JOB_STATES = new Set<PptJobState>([
  "QUEUED",
  "RUNNING",
  "READY",
  "FAILED",
  "EXPIRED",
]);
const PPT_SLIDE_WARNING_CODES = new Set<string>([
  "SLIDE_OMITTED", "SLIDE_SKIPPED_MISSING_MEDIA",
  "SLIDE_NOT_IN_DECK_ORDER", "ATTACHMENT_MISSING",
  "MEMBERSHIP_TENURE_BLOCKED",
]);

const STATUS_KEYS = [
  "jobId",
  "chapterId",
  "status",
  "phase",
  "queuePosition",
  "slidesCount",
  "slideKeys",
  "filename",
  "artifactSize",
  "etag",
  "createdAt",
  "startedAt",
  "completedAt",
  "expiresAt",
  "error",
  "warnings",
] as const;
const LEGACY_STATUS_KEYS = STATUS_KEYS.filter((key) => key !== "warnings");

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function invalid(reason: string): never {
  throw new TypeError(`Invalid PPT job response: ${reason}`);
}

function requireExactKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): void {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  if (
    actual.length !== expected.length ||
    actual.some((key, index) => key !== expected[index])
  ) {
    invalid("response has an invalid schema");
  }
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    invalid("response must be an object");
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    invalid(`${field} must be a non-empty string`);
  }
  return value;
}

function requireUuid(value: unknown, field: string): string {
  const parsed = requireString(value, field);
  if (!UUID_RE.test(parsed)) invalid(`${field} must be a canonical UUID`);
  return parsed;
}

function requireNullableString(value: unknown, field: string): string | null {
  if (value === null) return null;
  return requireString(value, field);
}

function requireNonNegativeInteger(
  value: unknown,
  field: string,
): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    invalid(`${field} must be a non-negative safe integer`);
  }
  return value as number;
}

function requireNullableInteger(value: unknown, field: string): number | null {
  return value === null ? null : requireNonNegativeInteger(value, field);
}

function requirePositiveInteger(value: unknown, field: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    invalid(`${field} must be a positive safe integer`);
  }
  return value as number;
}

function requireTimestamp(value: unknown, field: string): string {
  const parsed = requireString(value, field);
  if (!ISO_TIMESTAMP_RE.test(parsed) || !Number.isFinite(Date.parse(parsed))) {
    invalid(`${field} must be an ISO-8601 timestamp`);
  }
  return parsed;
}

function requireNullableTimestamp(value: unknown, field: string): string | null {
  return value === null ? null : requireTimestamp(value, field);
}

function parseError(value: unknown): PptJobError | null {
  if (value === null) return null;
  const record = requireRecord(value);
  requireExactKeys(record, ["code", "message", "diagnosticId"]);
  return {
    code: requireString(record.code, "error.code"),
    message: requireString(record.message, "error.message"),
    diagnosticId: requireUuid(record.diagnosticId, "error.diagnosticId"),
  };
}

function parseWarnings(value: unknown): PptJobWarning[] {
  if (!Array.isArray(value)) invalid("warnings must be an array");

  return value.map((warning, index) => {
    const record = requireRecord(warning);
    const code = requireString(record.code, `warnings[${index}].code`);
    if (code === 'STATS_CARDS_PRESENT') {
      requireExactKeys(record, ['code', 'slideCount', 'cardCount']);
      return { code, slideCount: requirePositiveInteger(record.slideCount, 'slideCount'),
        cardCount: requireNonNegativeInteger(record.cardCount, 'cardCount') };
    }
    if (PPT_SLIDE_WARNING_CODES.has(code)) {
      requireExactKeys(record, ["code", "slideKey", "label", "reason",
        ...(Object.hasOwn(record, "cutoffDate") ? ["cutoffDate"] : [])]);
      return {
        code: code as PptSlideWarningCode,
        slideKey: requireString(record.slideKey, `warnings[${index}].slideKey`),
        label: requireString(record.label, `warnings[${index}].label`),
        reason: requireString(record.reason, `warnings[${index}].reason`),
        ...(Object.hasOwn(record, "cutoffDate")
          ? { cutoffDate: requireString(record.cutoffDate, `warnings[${index}].cutoffDate`) }
          : {}),
      };
    }
    if (code !== "CHAMPION_PAGE_CAP_EXCEEDED") {
      // Future advisories must not prevent access to an otherwise valid job.
      // Only retain public display identifiers, never arbitrary future data.
      return {
        code,
        ...(typeof record.slideKey === "string" && record.slideKey ? { slideKey: record.slideKey } : {}),
        ...(typeof record.label === "string" && record.label ? { label: record.label } : {}),
      };
    }
    requireExactKeys(record, [
      "code",
      "slideKey",
      "configuredCap",
      "requiredPages",
    ]);
    const configuredCap = requirePositiveInteger(
      record.configuredCap,
      `warnings[${index}].configuredCap`,
    );
    const requiredPages = requirePositiveInteger(
      record.requiredPages,
      `warnings[${index}].requiredPages`,
    );
    if (requiredPages <= configuredCap) {
      invalid(`warnings[${index}].requiredPages must exceed configuredCap`);
    }
    return {
      code,
      slideKey: requireString(record.slideKey, `warnings[${index}].slideKey`),
      configuredCap,
      requiredPages,
    };
  });
}

function normalizeStatusRecord(record: Record<string, unknown>): Record<string, unknown> {
  if (Object.hasOwn(record, "warnings")) {
    requireExactKeys(record, STATUS_KEYS);
    return record;
  }
  requireExactKeys(record, LEGACY_STATUS_KEYS);
  return { ...record, warnings: [] };
}

export function parsePptJobStatus(value: unknown): PptJobStatus {
  const record = normalizeStatusRecord(requireRecord(value));

  if (typeof record.status !== "string" || !PPT_JOB_STATES.has(record.status as PptJobState)) {
    invalid("status is not recognized");
  }
  if (
    !Array.isArray(record.slideKeys) ||
    !record.slideKeys.every((key) => key === null || typeof key === "string")
  ) {
    invalid("slideKeys must be an array of strings or null values");
  }

  const job: PptJobStatus = {
    jobId: requireUuid(record.jobId, "jobId"),
    chapterId: requireString(record.chapterId, "chapterId"),
    status: record.status as PptJobState,
    phase: requireString(record.phase, "phase"),
    queuePosition: requireNullableInteger(record.queuePosition, "queuePosition"),
    slidesCount: requireNullableInteger(record.slidesCount, "slidesCount"),
    slideKeys: record.slideKeys as Array<string | null>,
    filename: requireNullableString(record.filename, "filename"),
    artifactSize: requireNullableInteger(record.artifactSize, "artifactSize"),
    etag: requireNullableString(record.etag, "etag"),
    createdAt: requireTimestamp(record.createdAt, "createdAt"),
    startedAt: requireNullableTimestamp(record.startedAt, "startedAt"),
    completedAt: requireNullableTimestamp(record.completedAt, "completedAt"),
    expiresAt: requireNullableTimestamp(record.expiresAt, "expiresAt"),
    error: parseError(record.error),
    warnings: parseWarnings(record.warnings),
  };

  if (job.status === "READY") {
    if (job.filename === null) invalid("READY PPT job is missing filename");
    if (job.artifactSize === null) {
      invalid("READY PPT job is missing artifactSize");
    }
    if (job.etag === null) invalid("READY PPT job is missing etag");
    if (job.expiresAt === null) invalid("READY PPT job is missing expiresAt");
  }

  return job;
}

export function parsePptJobAdmission(value: unknown): PptJobAdmission {
  const record = requireRecord(value);
  if (typeof record.deduplicated !== "boolean") {
    invalid("deduplicated must be a boolean");
  }
  const { deduplicated, ...status } = record;
  return {
    ...parsePptJobStatus(status),
    deduplicated,
  };
}

export function addPublicPptJobUrls<T extends PptJobStatus>(
  job: T,
): T & { statusUrl: string; downloadUrl: string } {
  const chapterQuery = `?chapterId=${encodeURIComponent(job.chapterId)}`;
  return {
    ...job,
    statusUrl: `/api/ppt/jobs/${job.jobId}${chapterQuery}`,
    downloadUrl: `/api/ppt/jobs/${job.jobId}/download${chapterQuery}`,
  };
}
