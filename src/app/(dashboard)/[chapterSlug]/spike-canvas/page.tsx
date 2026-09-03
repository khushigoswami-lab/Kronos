// ============================================================================
// /spike-canvas — react-konva integration spike (Phase A1, dev-only)
//
// Server-side env gate: returns 404 unless ENABLE_SPIKE=1 in the runtime env.
// In production this URL is unreachable. The actual canvas lives in the
// client component below; this page just gates access.
//
// Removed once Phase A2 (real editor at /layouts) ships and we're confident
// in the konva integration.
// ============================================================================

import { notFound } from "next/navigation";
import SpikeCanvasClient from "./SpikeCanvasClient";

export default function SpikeCanvasPage() {
  if (process.env.ENABLE_SPIKE !== "1") {
    notFound();
  }
  return <SpikeCanvasClient />;
}
