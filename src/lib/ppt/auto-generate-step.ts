import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const STEP_PATH = path.join(process.cwd(), "uploads", ".auto-generate-last-step.json");

/** Durable breadcrumb for CF-502 crashes (process death) when logs are unavailable. */
export function markAutoGenerateStep(
  step: string,
  extra: Record<string, unknown> = {},
): void {
  try {
    mkdirSync(path.dirname(STEP_PATH), { recursive: true });
    writeFileSync(
      STEP_PATH,
      JSON.stringify({ step, at: new Date().toISOString(), ...extra }),
      "utf8",
    );
  } catch {
    // Ignore — diagnostics must never break generate.
  }
}

export function readAutoGenerateStep(): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(STEP_PATH, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}
