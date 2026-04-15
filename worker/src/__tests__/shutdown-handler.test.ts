import { createShutdownHandler } from '../shutdown-handler';

test('shutdown waits for in-progress job before cleaning up browser', async () => {
  let jobFinished = false;
  let browserCleanedAfterJobFinished = false;

  const slowJob = new Promise<void>((resolve) => {
    setTimeout(() => {
      jobFinished = true;
      resolve();
    }, 50);
  });

  let currentJob: Promise<unknown> | null = slowJob;

  const handler = createShutdownHandler({
    getCurrentJobPromise: () => currentJob,
    browserCleanup: async () => {
      browserCleanedAfterJobFinished = jobFinished;
    },
    dbDisconnect: async () => {},
    logger: { info: () => {} },
    exit: () => {},
  });

  await handler.shutdown();

  expect(jobFinished).toBe(true);
  expect(browserCleanedAfterJobFinished).toBe(true);
});

test('shutdown cleans up immediately when no job is running', async () => {
  let browserCleaned = false;

  const handler = createShutdownHandler({
    getCurrentJobPromise: () => null,
    browserCleanup: async () => { browserCleaned = true; },
    dbDisconnect: async () => {},
    logger: { info: () => {} },
    exit: () => {},
  });

  await handler.shutdown();

  expect(browserCleaned).toBe(true);
});

test('shutdown is idempotent — second call is a no-op', async () => {
  let cleanupCount = 0;

  const handler = createShutdownHandler({
    getCurrentJobPromise: () => null,
    browserCleanup: async () => { cleanupCount++; },
    dbDisconnect: async () => {},
    logger: { info: () => {} },
    exit: () => {},
  });

  await handler.shutdown();
  await handler.shutdown();

  expect(cleanupCount).toBe(1);
});
