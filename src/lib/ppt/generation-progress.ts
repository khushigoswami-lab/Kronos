export const DEFAULT_RUN_MS = 210000;
const HISTORY_LIMIT = 5;
const MAX_RUN_MS = 30 * 60 * 1000;

export interface RunDuration { jobId: string; runMs: number }
type HistoryReader = Pick<Storage, "getItem">;
type HistoryStore = Pick<Storage, "getItem" | "setItem">;

export interface GenerationView {
  phase: string;
  phaseLabel?: string;
  jobId?: string | null;
  chapterId?: string;
  createdAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  expiresAt?: string | null;
  submittedAtMs?: number;
  packagingAtMs?: number;
  queuePosition?: number | null;
  slidesCount?: number;
  artifactSize?: number | null;
  error?: string | null;
  errorCode?: string;
  diagnosticId?: string;
  retryAtMs?: number;
  reconnecting?: boolean;
  downloadUrl?: string | null;
  filename?: string | null;
  generation?: GenerationDescription;
}

export interface GenerationDescription {
  stage: "idle" | "preparing" | "queued" | "building" | "saving" | "ready" | "slow" | "reconnecting" | "failed" | "expired";
  headline: string;
  detail: string;
  percent: number | null;
  timeLine: string;
  elapsedMs: number;
  retrySeconds: number;
  reference?: string;
}

function validRuns(value: unknown): RunDuration[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter((entry): entry is RunDuration => {
    if (!entry || typeof entry.jobId !== "string" || typeof entry.runMs !== "number" ||
        !Number.isFinite(entry.runMs) || entry.runMs < 5000 || entry.runMs > MAX_RUN_MS || seen.has(entry.jobId)) return false;
    seen.add(entry.jobId);
    return true;
  }).slice(-HISTORY_LIMIT);
}

export function readRunHistory(chapterId: string, storage?: HistoryReader): RunDuration[] {
  try {
    return validRuns(JSON.parse((storage ?? localStorage).getItem(`ppt-generation-history:v1:${chapterId}`) ?? "[]"));
  } catch { return []; }
}

export function recordRun(chapterId: string, jobId: string, runMs: number, storage?: HistoryStore): void {
  try {
    const store = storage ?? localStorage;
    const history = readRunHistory(chapterId, store);
    if (history.some((entry) => entry.jobId === jobId) || !validRuns([{ jobId, runMs }]).length) return;
    store.setItem(`ppt-generation-history:v1:${chapterId}`, JSON.stringify([...history, { jobId, runMs }].slice(-HISTORY_LIMIT)));
  } catch { /* Storage is optional; it never blocks a deck. */ }
}

export function estimateRun(history: RunDuration[] = []) {
  const sorted = validRuns(history).map((entry) => entry.runMs).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length ? {
    runMs: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    lowMs: sorted[0], highMs: sorted[sorted.length - 1], hasHistory: true,
  } : { runMs: DEFAULT_RUN_MS, lowMs: 180000, highMs: 250000, hasHistory: false };
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${Math.max(0, Math.round(bytes))} bytes`;
}

export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function timestamp(value?: string | null): number | null {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function errorCopy(code?: string): string {
  switch (code) {
    case "RENDER_FAILED": return "A slide could not be built. Try Again. If it fails again, send the reference to support.";
    case "ASSET_VALIDATION_FAILED": return "Some photos or files for this deck are missing or unreadable. Check the warnings on the slides that use photos or videos, then Try Again.";
    case "ARTIFACT_TOO_LARGE": return "The finished deck is larger than the 5 GB limit. Remove large videos from slides, then Try Again.";
    case "STORAGE_PRESSURE": case "HTTP_507": return "The server is short of storage space. Try again in a few minutes.";
    case "PACKAGE_FAILED": case "BUNDLE_VALIDATION_FAILED": case "ARTIFACT_INVALID": return "The deck was built but the download file could not be created. Try Again.";
    case "WORKER_DISPATCH_FAILED": return "The deck could not be started. Try Again.";
    case "INTERRUPTED_TWICE": return "The server restarted twice while building your deck. Try Again.";
    case "HTTP_429": return "Three decks are already waiting.";
    case "HTTP_502": case "HTTP_503": case "HTTP_504": return "The deck service is temporarily unavailable. Try Again in a minute.";
    case "EXPIRED": case "HTTP_410": return "This deck is no longer stored. Build it again.";
    case "HTTP_401": return "Your session has expired. Sign in again, then Try Again.";
    case "HTTP_403": return "You do not have access to this deck. Ask your chapter administrator for help.";
    default: return "Something went wrong while building your deck. Try Again.";
  }
}

export function describeGeneration(view: GenerationView, now: number, history: RunDuration[] = [], previousPercent = 0): GenerationDescription {
  const estimate = estimateRun(history);
  const started = timestamp(view.startedAt);
  const completed = timestamp(view.completedAt);
  const elapsedMs = Math.max(0, now - (started ?? view.submittedAtMs ?? now));
  const result: GenerationDescription = { stage: "idle", headline: "", detail: "", percent: null, timeLine: "", elapsedMs, retrySeconds: 0 };
  // READY is the only state that may reach 100. Active states also defend
  // against a stale terminal percentage being supplied by a consumer.
  const monotonic = (value: number) => Math.min(99, Math.max(0, previousPercent, value));
  if (view.phase === "idle") return result;
  if (view.phase === "error") {
    const expired = view.errorCode === "EXPIRED" || view.errorCode === "HTTP_410";
    return { ...result, stage: expired ? "expired" : "failed", headline: expired ? "This Deck Is No Longer Stored" : "We Couldn't Finish Your Deck",
      detail: errorCopy(view.errorCode), retrySeconds: Math.max(0, Math.ceil(((view.retryAtMs ?? now) - now) / 1000)),
      reference: view.diagnosticId && /^[a-zA-Z0-9-]+$/.test(view.diagnosticId) ? view.diagnosticId.slice(0, 8) : undefined };
  }
  if (view.phase === "done") {
    const expiry = timestamp(view.expiresAt);
    const facts = [view.slidesCount ? `${view.slidesCount} slides` : "", view.artifactSize ? formatBytes(view.artifactSize) : "",
      started !== null && completed !== null ? `built in ${formatElapsed(completed - started)}` : ""].filter(Boolean).join(" · ");
    return { ...result, stage: "ready", headline: "Your Deck Is Ready", percent: 100,
      detail: `${facts}${expiry !== null ? `${facts ? ". " : ""}Available until ${new Date(expiry).toLocaleString()}.` : ""}` };
  }
  if (view.reconnecting) return { ...result, stage: "reconnecting", headline: "Reconnecting...", detail: "We lost contact with the server. Your deck keeps building on the server.", percent: previousPercent ? monotonic(previousPercent) : null };
  if (view.phase === "queued") {
    if (!view.jobId && view.submittedAtMs !== undefined) return { ...result, stage: "preparing", headline: "Collecting Your Meeting Data",
      detail: "Reading members, roles and slide settings. This takes a few seconds.", percent: monotonic(2 + 2 * Math.min(elapsedMs / 8000, 1)) };
    const ahead = view.queuePosition ? view.queuePosition - 1 : null;
    return { ...result, stage: "queued", headline: ahead === null ? "Waiting in Line" : ahead <= 0 ? "You're Next in Line" : `${ahead} ${ahead === 1 ? "Deck" : "Decks"} Ahead of Yours`,
      detail: ahead === 0 ? "Another deck is being built. Yours starts as soon as it finishes." : "Decks are built one at a time.", percent: monotonic(5),
      timeLine: `A deck usually takes about ${Math.round(estimate.lowMs / 60000)} to ${Math.round(estimate.highMs / 60000)} minutes.` };
  }
  if (view.phase === "packaging") return { ...result, stage: "saving", headline: "Saving Your File",
    detail: `Checking the file and adding linked PowerPoint files.${view.slidesCount ? ` ${view.slidesCount} slides.` : ""}`,
    percent: monotonic(88 + 11 * Math.min(Math.max(0, now - (view.packagingAtMs ?? now)) / (0.1 * estimate.runMs), 0.9)), timeLine: "Less than a minute left." };
  const candidate = started === null ? null : 5 + 83 * Math.min(elapsedMs / (0.9 * estimate.runMs), 0.97);
  if (started !== null && (elapsedMs > 1.3 * estimate.highMs || elapsedMs > 360000)) return { ...result, stage: "slow", headline: "Taking Longer Than Usual",
    detail: "Your deck is still being built. You can keep waiting or leave this page.", percent: monotonic(previousPercent || candidate!) };
  const left = Math.max(estimate.runMs - elapsedMs, 0);
  return { ...result, stage: "building", headline: "Building Your Slides",
    detail: "This is the longest step. Photos, logos and videos are added as each slide is built.", percent: candidate === null ? null : monotonic(candidate),
    timeLine: !estimate.hasHistory ? "Usually takes about 3 to 4 minutes." : left > 90000 ? `About ${Math.round(left / 60000)} minutes left.` : left >= 30000 ? "About a minute left." : "Less than a minute left." };
}
