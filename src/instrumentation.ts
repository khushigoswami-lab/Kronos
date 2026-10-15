/** Next.js calls register once when its server starts (including standalone). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startRntRetention } = await import("@/lib/rnt-retention");
    startRntRetention();
  }
}
