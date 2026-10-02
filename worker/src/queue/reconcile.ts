import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";

/**
 * Observe automation configuration after a worker restart.
 *
 * An operator command is the sole authority for creating, enabling, disabling,
 * validating, or initially syncing BNI automation. In particular, an absent
 * row is NEVER_CONFIGURED and an existing `isEnabled: false` row is an
 * explicit manual stop; neither is a repair target for this worker loop.
 */
export async function reconcileChaptersWithCredentials(): Promise<void> {
  try {
    const chapters = await prisma.chapter.findMany({
      where: { bniCredential: { isNot: null } },
      include: {
        bniCredential: true,
        bniFetchSchedule: true,
      },
    });

    for (const chapter of chapters) {
      if (!chapter.bniFetchSchedule) {
        logger.debug("Reconciliation observed never-configured BNI automation", {
          chapterId: chapter.id,
        });
      } else if (!chapter.bniFetchSchedule.isEnabled) {
        logger.debug("Reconciliation preserved manually disabled BNI automation", {
          chapterId: chapter.id,
        });
      }
    }
  } catch (error) {
    logger.error("Error observing BNI automation configuration", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
