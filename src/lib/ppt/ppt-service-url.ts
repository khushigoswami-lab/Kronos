/**
 * Fail-closed PPT service base URL.
 * Never silently fall back to localhost — that masks misconfiguration in Docker/prod.
 */
export function getPptServiceUrl(): string {
  const configured = process.env.PPT_SERVICE_URL?.trim();
  if (!configured) {
    throw new Error(
      "PPT_SERVICE_URL is not configured. Set it to the ppt-service base URL (e.g. http://ppt-service:5051).",
    );
  }
  return configured.replace(/\/$/, "");
}
