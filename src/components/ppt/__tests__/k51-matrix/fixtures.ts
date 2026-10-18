import { createPptBuilderJobPointer, persistPptBuilderJobPointer } from "@/hooks/usePptBuilderJobResume";
import { defaultMeetingDate } from "@/lib/ppt/default-meeting-date";

export const surfaces = ["Slide Manager", "Header", "Meeting Build", "PPT Builder auto", "PPT Builder manual"] as const;
export type Surface = typeof surfaces[number];
export const states = ["Queued", "Building slides", "Packaging", "Ready", "Failed with Try Again", "Reconnecting", "Resume", "Long-running", "HTTP 429", "HTTP 502", "HTTP 503", "HTTP 504"] as const;
export const jobId = "11111111-1111-4111-8111-111111111111";
export const retryJobId = "22222222-2222-4222-8222-222222222222";
export const chapterId = "chapter-1";
export const now = Date.parse("2026-10-18T13:45:00Z");
export const startedAt = new Date(now - 65_000).toISOString();
export const expiresAt = new Date(now + 86_400_000).toISOString();
export const urls = (id = jobId) => ({
  statusUrl: `/api/ppt/jobs/${id}?chapterId=${chapterId}`,
  downloadUrl: `/api/ppt/jobs/${id}/download?chapterId=${chapterId}`,
});
export function job(state: "QUEUED" | "RUNNING" | "PACKAGING" | "READY" | "FAILED", id = jobId) {
  const ready = state === "READY";
  return {
    jobId: id, chapterId, status: state === "PACKAGING" ? "RUNNING" : state,
    phase: state === "PACKAGING" ? "packaging" : state.toLowerCase(),
    queuePosition: state === "QUEUED" ? 1 : null,
    slidesCount: ready || state === "PACKAGING" ? 8 : null,
    slideKeys: ready ? ["one"] : [], filename: ready ? "meeting.zip" : null,
    artifactSize: ready ? 163_000_000 : null, etag: ready ? '"ready"' : null,
    createdAt: startedAt, startedAt: state === "QUEUED" ? null : startedAt,
    completedAt: ready || state === "FAILED" ? new Date(now - 23_000).toISOString() : null,
    expiresAt: ready ? expiresAt : null,
    error: state === "FAILED" ? { code: "RENDER_FAILED", message: "test-only private backend detail", diagnosticId: jobId } : null,
    ...urls(id),
  };
}
export function seed(surface: Surface) {
  const meetingDate = surface === "Meeting Build" ? "2026-10-21" : defaultMeetingDate(new Date());
  let storageKey = `ppt-generation:${chapterId}:${meetingDate}`;
  if (surface.startsWith("PPT Builder")) {
    const pointer = createPptBuilderJobPointer(chapterId, meetingDate, surface.endsWith("manual") ? "manual" : "auto");
    persistPptBuilderJobPointer(pointer);
    storageKey = pointer.storageKey;
  }
  const stored = JSON.stringify({ jobId, chapterId, meetingDate, ...urls() });
  localStorage.setItem(storageKey, stored);
  return { meetingDate, storageKey, stored };
}

// loader-spec.md 3.2 exact headline/detail rows (no locally invented wording):
// Waiting, position 1: "You're Next in Line" / "Another deck is being built. Yours starts as soon as it finishes."
// Building (L1): "Building Your Slides" / "This is the longest step. Photos, logos and videos are added as each slide is built."
// Saving: "Saving Your File" / "Checking the file and adding linked PowerPoint files. {N} slides."
// Ready: "Your Deck Is Ready" / "{N} slides . {size} . built in {mm:ss}. Available until {expiry}."
// Lost contact: "Reconnecting..." / "We lost contact with the server. Your deck is still being built here."
// Failed: "We Couldn't Finish Your Deck"; RENDER_FAILED: "A slide could not be built." / "Try Again. If it fails again, send the reference to support."
// Resume is a lifecycle, not a new spec stage: after authoritative RUNNING it must show Building (L1).
export const copy = {
  Queued: ["You're Next in Line", "Another deck is being built. Yours starts as soon as it finishes."],
  "Building slides": ["Building Your Slides", "This is the longest step. Photos, logos and videos are added as each slide is built."],
  Packaging: ["Saving Your File", "Checking the file and adding linked PowerPoint files. 8 slides."],
  Ready: ["Your Deck Is Ready", `8 slides . 163 MB . built in 0:42. Available until ${new Date(expiresAt).toLocaleString()}.`],
  "Failed with Try Again": ["We Couldn't Finish Your Deck", "A slide could not be built. Try Again. If it fails again, send the reference to support. Reference: 11111111. Quote this if you ask for help."],
  Reconnecting: ["Reconnecting...", "We lost contact with the server. Your deck is still being built here."],
  Resume: ["Building Your Slides", "This is the longest step. Photos, logos and videos are added as each slide is built."],
  // spec 3.2 line 158: "Taking Longer Than Usual" /
  // "Your deck is still being built. You can keep waiting or leave this page."
  // Threshold: "elapsed over 1.3 x the upper estimate, or over 6 min".
  "Long-running": ["Taking Longer Than Usual", "Your deck is still being built. You can keep waiting or leave this page."],
  // spec 3.2 line 187: "Three decks are already waiting." /
  // "Try again in {Retry-After} seconds (button enables itself)."
  // line 188 (502/503/504): "The deck service is temporarily unavailable." /
  // "Try Again in a minute."
  "HTTP 429": ["We Couldn't Finish Your Deck", "Three decks are already waiting. Try again in 7 seconds (button enables itself)."],
  "HTTP 502": ["We Couldn't Finish Your Deck", "The deck service is temporarily unavailable. Try Again in a minute."],
  "HTTP 503": ["We Couldn't Finish Your Deck", "The deck service is temporarily unavailable. Try Again in a minute."],
  "HTTP 504": ["We Couldn't Finish Your Deck", "The deck service is temporarily unavailable. Try Again in a minute."],
} as const;

// spec 3.2 line 171, also Header after its existing L1+ (b) resume upgrade.
// RUNNING responses have expiresAt:null. Do not invent a storage deadline.
export const resumeNote = (expiry = "the expiry shown on the ready card") =>
  `You can leave this page. Your deck keeps building on the server. Come back to this page on this computer and pick the same meeting date; the Download button will be here until ${expiry}.`;
export const unzip = "Unzip the file, then open main.pptx. Keep the presentations folder next to it.";
export const browserDownload = "Your browser downloads the file next. Large files can take a minute.";
