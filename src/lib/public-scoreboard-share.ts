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
