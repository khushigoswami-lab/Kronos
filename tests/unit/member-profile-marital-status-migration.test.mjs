import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const migrationUrl = new URL(
  "../../prisma/migrations/20261006114000_member_profile_marital_status_enum/migration.sql",
  import.meta.url,
);

test("member-profile marital-status migration scopes its DDL lock timeout to its transaction", async () => {
  const migration = await readFile(fileURLToPath(migrationUrl), "utf8");

  assert.match(migration, /\r?\nBEGIN;\r?\nSET LOCAL lock_timeout = '5s';/);
  assert.match(
    migration,
    /WHEN NULLIF\(TRIM\("maritalStatus"::text\), ''\) IS NULL THEN NULL/,
  );
  assert.match(migration, /END \$\$;\r?\nCOMMIT;\s*$/);
});
