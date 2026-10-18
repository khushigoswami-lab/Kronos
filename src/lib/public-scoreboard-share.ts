/** Read public scoreboard PIN from chapter.settings JSON (or settings API payload). */
export function extractPublicPin(settings: unknown): string | null {
  if (!settings || typeof settings !== "object" || !("publicPin" in settings)) {
    return null;
  }
  const pin = String((settings as Record<string, unknown>).publicPin ?? "").trim();
  return pin || null;
}

export type PublicScoreboardShare = {
  chapterName: string;
  publicPath: string;
  publicPin: string | null;
};

/** Load only the public share fields under Traffic Lights read authority. */
export async function fetchPublicScoreboardShare(chapterId: string): Promise<PublicScoreboardShare | null> {
  const response = await fetch(`/api/chapters/${chapterId}/public-scoreboard-share`);
  if (!response.ok) return null;
  const body = (await response.json()) as { data: PublicScoreboardShare };
  return body.data;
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
