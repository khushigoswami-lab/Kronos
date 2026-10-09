import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const migrationUrl = new URL(
  "../../prisma/migrations/20261009150000_meeting_day_scheduling_for_all/migration.sql",
  import.meta.url,
);
const schemaUrl = new URL(
  "../../prisma/schema.prisma",
  import.meta.url,
);

test("meeting-day scheduling migration sets default true and clears nextScheduledAt for recalculation", async () => {
  const migration = await readFile(fileURLToPath(migrationUrl), "utf8");

  assert.match(
    migration,
    /ALTER TABLE "BniFetchSchedule" ALTER COLUMN "useMeetingDayScheduling" SET DEFAULT true;/
  );
  assert.match(
    migration,
    /UPDATE "BniFetchSchedule" SET "useMeetingDayScheduling" = true, "nextScheduledAt" = NULL;/
  );
});

test("prisma schema defaults useMeetingDayScheduling to true", async () => {
  const schema = await readFile(fileURLToPath(schemaUrl), "utf8");

  assert.match(
    schema,
    /useMeetingDayScheduling\s+Boolean\s+@default\(true\)/
  );
});
