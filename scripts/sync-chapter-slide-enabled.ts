/**
 * SUPER_ADMIN-safe one-shot: make a target chapter's enabled SlideDefinition
 * set match a source chapter (typically Test ← Kronos on staging).
 *
 * Steps:
 *   1. seedDefaultSlides(target) — insert any catalog keys the target is missing
 *      (new rows follow defaultEnabledForNewSlide; we then overwrite isEnabled).
 *   2. For every slideKey present on the source, set the target row's isEnabled
 *      to the source value (matched by slideKey). Does NOT delete rows, chapters,
 *      or custom slides; target-only keys are left unchanged.
 *
 * By default (`--catalog-only`, on): only sync non-custom, non-`__clone_` keys so
 * Kronos chapter-specific customs are not required on Test. Pass `--include-custom`
 * to also flip shared custom keys that already exist on the target.
 *
 * Legacy catalog keys present on the source but missing on the target (e.g.
 * slide_18_club_recognition removed from SLIDE_CATALOG) are reported; recreate
 * them via the slide-definitions POST API if still needed.
 *
 * Usage (staging DATABASE_URL in env):
 *   npx tsx scripts/sync-chapter-slide-enabled.ts --from kronos --to test
 *   npx tsx scripts/sync-chapter-slide-enabled.ts --from <slug|id> --to <slug|id> --dry-run
 *
 * Prefer this over prisma/backfill-enable-all-standard-slides.ts when the goal
 * is parity with Kronos rather than "enable DEFAULT_STARTER_SLIDE_KEYS only".
 */

import { PrismaClient } from "@prisma/client";
import { seedDefaultSlides } from "../src/lib/seedRoleDefaults";

const prisma = new PrismaClient();

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

function isCatalogKey(slideKey: string, isCustom: boolean): boolean {
  if (isCustom) return false;
  if (slideKey.includes("__clone_")) return false;
  return true;
}

async function resolveChapter(slugOrId: string) {
  const bySlug = await prisma.chapter.findFirst({
    where: { slug: slugOrId },
    select: { id: true, name: true, slug: true },
  });
  if (bySlug) return bySlug;
  const byId = await prisma.chapter.findUnique({
    where: { id: slugOrId },
    select: { id: true, name: true, slug: true },
  });
  if (byId) return byId;
  throw new Error(`Chapter not found: ${slugOrId}`);
}

async function main() {
  const fromRef = argValue("--from");
  const toRef = argValue("--to");
  const dryRun = process.argv.includes("--dry-run");
  const includeCustom = process.argv.includes("--include-custom");
  const catalogOnly = !includeCustom;

  if (!fromRef || !toRef) {
    console.error(
      "Usage: npx tsx scripts/sync-chapter-slide-enabled.ts --from <slug|id> --to <slug|id> [--dry-run] [--include-custom]",
    );
    process.exit(1);
  }

  const source = await resolveChapter(fromRef);
  const target = await resolveChapter(toRef);

  if (source.id === target.id) {
    throw new Error("Source and target chapter must differ");
  }

  console.log(
    `${dryRun ? "[dry-run] " : ""}Sync enabled flags: "${source.name}" (${source.slug}) → "${target.name}" (${target.slug})` +
      ` [${catalogOnly ? "catalog-only" : "include-custom"}]`,
  );

  if (!dryRun) {
    await seedDefaultSlides(prisma, target.id);
  } else {
    console.log("[dry-run] would call seedDefaultSlides for target");
  }

  const [sourceRows, targetRows] = await Promise.all([
    prisma.slideDefinition.findMany({
      where: { chapterId: source.id, isArchived: false },
      select: { slideKey: true, isEnabled: true, isCustom: true },
    }),
    prisma.slideDefinition.findMany({
      where: { chapterId: target.id, isArchived: false },
      select: { id: true, slideKey: true, isEnabled: true, isCustom: true },
    }),
  ]);

  const sourceEnabled = new Map(
    sourceRows
      .filter((r) => (catalogOnly ? isCatalogKey(r.slideKey, r.isCustom) : true))
      .map((r) => [r.slideKey, r.isEnabled]),
  );
  const targetByKey = new Map(targetRows.map((r) => [r.slideKey, r]));

  let enable = 0;
  let disable = 0;
  let missingOnTarget = 0;

  for (const [slideKey, wantEnabled] of sourceEnabled) {
    const row = targetByKey.get(slideKey);
    if (!row) {
      missingOnTarget += 1;
      console.warn(`  missing on target (after seed): ${slideKey}`);
      continue;
    }
    if (row.isEnabled === wantEnabled) continue;
    if (wantEnabled) enable += 1;
    else disable += 1;
    if (!dryRun) {
      await prisma.slideDefinition.update({
        where: { id: row.id },
        data: { isEnabled: wantEnabled },
      });
    } else {
      console.log(
        `  [dry-run] ${slideKey}: ${row.isEnabled} → ${wantEnabled}`,
      );
    }
  }

  const catalogFilter = (r: { slideKey: string; isCustom: boolean; isEnabled: boolean }) =>
    r.isEnabled && (catalogOnly ? isCatalogKey(r.slideKey, r.isCustom) : true);

  const srcCount = sourceRows.filter(catalogFilter).length;
  const tgtAfter = await prisma.slideDefinition.findMany({
    where: { chapterId: target.id, isArchived: false },
    select: { slideKey: true, isEnabled: true, isCustom: true },
  });
  const tgtCount = tgtAfter.filter(catalogFilter).length;

  console.log(
    `Done. flipped enable=${enable} disable=${disable} missingOnTarget=${missingOnTarget}`,
  );
  console.log(
    `${catalogOnly ? "Catalog" : "All"} enabled counts: source=${srcCount} target=${tgtCount}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
