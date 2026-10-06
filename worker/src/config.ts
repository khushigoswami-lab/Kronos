export const config = {
  // Worker identification
  workerId: process.env.WORKER_ID || `worker-${process.pid}`,
  // Image tag / commit this worker was built from (set by the Docker build), so
  // operators can tell which code is actually running.
  buildVersion: process.env.WORKER_BUILD_VERSION || "unknown",

  // Polling configuration
  pollIntervalMs: parseInt(process.env.POLL_INTERVAL_MS || "5000", 10),
  lockTimeoutMs: parseInt(process.env.LOCK_TIMEOUT_MS || "300000", 10), // 5 minutes

  // R&T lock: for this long before a chapter's slip cutoff the worker claims
  // only RT_LOCK jobs, so nothing else is running (or retrying) at the cutoff.
  rtLockQuietMs: parseInt(process.env.RT_LOCK_QUIET_MS || "1200000", 10), // 20 minutes

  // Browser configuration
  browser: {
    headless: process.env.BROWSER_HEADLESS !== "false",
    slowMo: parseInt(process.env.BROWSER_SLOW_MO || "0", 10),
    timeout: parseInt(process.env.BROWSER_TIMEOUT || "60000", 10),
    recycleAfterJobs: parseInt(process.env.BROWSER_RECYCLE_AFTER || "10", 10),
  },

  // BNI Connect URLs
  bni: {
    loginUrl: "https://www.bniconnectglobal.com/login/",
    baseUrl: "https://www.bniconnectglobal.com",
  },

  // Main App API configuration
  api: {
    baseUrl: process.env.MAIN_APP_URL || "http://localhost:3000",
    workerApiKey: process.env.WORKER_API_KEY || "",
  },

  // Retry configuration
  retry: {
    maxAttempts: 3,
    baseDelayMs: 60000, // 1 minute
    maxDelayMs: 900000, // 15 minutes
    backoffMultiplier: 3,
  },
};
