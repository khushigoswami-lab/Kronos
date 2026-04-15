export interface ShutdownDeps {
  getCurrentJobPromise: () => Promise<unknown> | null;
  browserCleanup: () => Promise<void>;
  dbDisconnect: () => Promise<void>;
  logger: { info: (msg: string) => void };
  exit: (code: number) => void;
}

export function createShutdownHandler(deps: ShutdownDeps) {
  let isShuttingDown = false;

  async function shutdown(): Promise<void> {
    if (isShuttingDown) return;
    isShuttingDown = true;

    const currentJobPromise = deps.getCurrentJobPromise();
    if (currentJobPromise) {
      deps.logger.info('Shutdown signal received — waiting for current job to finish...');
      await currentJobPromise;
    }

    deps.logger.info('Shutting down worker');
    await deps.browserCleanup();
    await deps.dbDisconnect();
    deps.logger.info('Worker shutdown complete');
    deps.exit(0);
  }

  return {
    shutdown,
    get isShuttingDown() {
      return isShuttingDown;
    },
  };
}
