/** Read public scoreboard PIN from chapter.settings JSON (or settings API payload). */
export function extractPublicPin(settings: unknown): string | null {
  if (!settings || typeof settings !== "object" || !("publicPin" in settings)) {
    return null;
  }
  const pin = String((settings as Record<string, unknown>).publicPin ?? "").trim();
  return pin || null;
}

/** Load the configured PIN for share (server settings blob). */
export async function fetchChapterPublicPin(chapterId: string): Promise<string | null> {
  const response = await fetch(`/api/chapters/${chapterId}/settings`);
  if (!response.ok) return null;
  const body = (await response.json()) as { data?: unknown };
  return extractPublicPin(body.data);
}

/** Pre-filled message for sharing the public Traffic Lights scoreboard. */
export function buildPublicScoreboardShareMessage(params: {
  chapterName?: string | null;
  publicUrl: string;
  publicPin?: string | null;
}): string {
  const chapter = params.chapterName?.trim();
  const heading = chapter
    ? `${chapter} — Traffic Lights scoreboard`
    : "Traffic Lights scoreboard";

  const lines = [heading, "", params.publicUrl.trim()];

  const pin = params.publicPin?.trim();
  if (pin) {
    lines.push("", `PIN to view: ${pin}`);
  }

  return lines.join("\n");
}

export function whatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
