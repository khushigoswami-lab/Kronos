const FALLBACK_DEPLOYED_BUILD_VERSION = "unknown";

/** The deployed image tag used by health checks and renderer cache keys. */
export function getDeployedBuildVersion(): string {
  return process.env.IMAGE_TAG?.trim() || FALLBACK_DEPLOYED_BUILD_VERSION;
}
