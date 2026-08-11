import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const migrationPath = join(
  here,
  "..",
  "..",
  "prisma",
  "migrations",
  "20260811_add_triple_four_diamond_club_slides",
  "migration.sql",
);
const testUrlVariable = "TRIPLE_FOUR_DIAMOND_MIGRATION_TEST_DATABASE_URL";
const containerName = "kronos-triple-four-diamond-migration-check";
const testDatabaseName = "triple_four_diamond_migration_check";
const testPort = "55433";
const testPassword = "triple_four_diamond_check_only";

function command(commandName, args, options = {}) {
  const result = spawnSync(commandName, args, {
    cwd: join(here, "..", ".."),
    encoding: "utf8",
    ...options,
  });

  if (result.error) {
    throw result.error;
  }

  return result;
}

function run(commandName, args, options) {
  const result = command(commandName, args, options);
  if (result.status !== 0) {
    throw new Error(
      `${commandName} ${args.join(" ")} failed (${result.status}):\n${result.stderr || result.stdout}`,
    );
  }
  return result.stdout.trim();
}

function validateDisposableUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${testUrlVariable} must be a valid PostgreSQL URL`);
  }

  assert.equal(url.protocol, "postgresql:");
  assert.ok(["127.0.0.1", "::1", "localhost"].includes(url.hostname));
  assert.equal(url.port, testPort);
  assert.equal(url.pathname, `/${testDatabaseName}`);
  assert.equal(url.username, "postgres");
  assert.equal(url.password, testPassword);
  assert.equal(url.searchParams.get("schema"), "public");
}

function psql(container, sql, { expectFailure = false } = {}) {
  const result = command(
    "docker",
    ["exec", "-i", container, "psql", "-v", "ON_ERROR_STOP=1", "-At", "-U", "postgres", "-d", testDatabaseName],
    { input: sql },
  );

  if (expectFailure) {
    assert.notEqual(result.status, 0, `expected migration failure, got: ${result.stdout}`);
    return result;
  }

  if (result.status !== 0) {
    throw new Error(`psql failed (${result.status}):\n${result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
}

function insertChapter(id) {
  return `INSERT INTO "Chapter" ("id", "name", "slug", "createdAt", "updatedAt")
VALUES ('${id}', '${id}', '${id}', NOW(), NOW());`;
}

function insertSlide(id, chapterId, slideKey, label, displayOrder) {
  return `INSERT INTO "SlideDefinition" (
  "id", "chapterId", "slideKey", "label", "slideType", "section",
  "templateKey", "displayOrder", "isEnabled", "isCustom", "config", "createdAt", "updatedAt"
) VALUES (
  '${id}', '${chapterId}', '${slideKey}', '${label}', 'RULES_BASED',
  'Clubs & Recognition', 'multi_person', ${displayOrder}, true, false, '{}'::jsonb, NOW(), NOW()
);`;
}

function rowsFor(container, chapterId) {
  return psql(
    container,
    `SELECT "slideKey" || '|' || "label" || '|' || "slideType" || '|' || "section" || '|' ||
      "templateKey" || '|' || "displayOrder" || '|' || "isEnabled" || '|' || "isCustom" || '|' || "config"
     FROM "SlideDefinition"
     WHERE "chapterId" = '${chapterId}'
     ORDER BY "displayOrder", "slideKey";`,
  ).split("\n").filter(Boolean);
}

function targetCountAndLaterOrder(container, chapterId) {
  return psql(
    container,
    `SELECT COUNT(*) FILTER (WHERE "slideKey" IN ('slide_20a_triple_diamond_club', 'slide_20b_four_diamonds_club')) ||
      '|' || MAX("displayOrder") FILTER (WHERE "slideKey" = 'slide_21_green_smiley')
     FROM "SlideDefinition" WHERE "chapterId" = '${chapterId}';`,
  );
}

const testUrl = process.env[testUrlVariable];

test(
  "Diamond migration executes atomically against an opt-in disposable PostgreSQL database",
  { skip: !testUrl && `${testUrlVariable} is not set` },
  async (t) => {
    validateDisposableUrl(testUrl);
    // This reads the artifact solely to supply psql with the SQL it executes.
    const migrationSql = readFileSync(migrationPath, "utf8");
    const hadDatabaseUrl = Object.hasOwn(process.env, "DATABASE_URL");
    const originalDatabaseUrl = process.env.DATABASE_URL;
    let containerCreated = false;

    try {
      const existingNames = run("docker", ["ps", "-a", "--format", "{{.Names}}"]).split("\n");
      assert.ok(!existingNames.includes(containerName), `refusing to reuse existing container ${containerName}`);

      run("docker", [
        "run", "--detach", "--name", containerName,
        "--env", `POSTGRES_PASSWORD=${testPassword}`,
        "--env", `POSTGRES_DB=${testDatabaseName}`,
        "--publish", `127.0.0.1:${testPort}:5432`,
        "postgres:16-alpine",
      ]);
      containerCreated = true;
      t.diagnostic(`created disposable container: ${containerName}`);

      let ready = false;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const result = command("docker", ["exec", containerName, "pg_isready", "-U", "postgres", "-d", testDatabaseName]);
        if (result.status === 0) {
          ready = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      assert.ok(ready, "disposable PostgreSQL did not become ready");

      run("npx", ["prisma", "db", "push", "--skip-generate"], {
        env: { ...process.env, DATABASE_URL: testUrl },
      });

      psql(containerName, `
${insertChapter("zero-target")}
${insertSlide("zero-double", "zero-target", "slide_20_double_diamond_club", "Double Diamond Club Members", 20)}
${insertSlide("zero-green", "zero-target", "slide_21_green_smiley", "Green Smiley Members", 21)}
${insertChapter("already-complete")}
${insertSlide("complete-double", "already-complete", "slide_20_double_diamond_club", "Double Diamond Club Members", 20)}
${insertSlide("complete-triple", "already-complete", "slide_20a_triple_diamond_club", "Triple Diamond Club Members (18-23 lifetime sponsors)", 21)}
${insertSlide("complete-four", "already-complete", "slide_20b_four_diamonds_club", "Four Diamonds Club Members (24+ lifetime sponsors)", 22)}
${insertSlide("complete-green", "already-complete", "slide_21_green_smiley", "Green Smiley Members", 23)}
`);

      const completeBefore = rowsFor(containerName, "already-complete");
      psql(containerName, migrationSql);
      const expectedZeroRows = [
        "slide_20_double_diamond_club|Double Diamond Club Members|RULES_BASED|Clubs & Recognition|multi_person|20|t|f|{}",
        "slide_20a_triple_diamond_club|Triple Diamond Club Members (18-23 lifetime sponsors)|RULES_BASED|Clubs & Recognition|multi_person|21|t|f|{}",
        "slide_20b_four_diamonds_club|Four Diamonds Club Members (24+ lifetime sponsors)|RULES_BASED|Clubs & Recognition|multi_person|22|t|f|{}",
        "slide_21_green_smiley|Green Smiley Members|RULES_BASED|Clubs & Recognition|multi_person|23|t|f|{}",
      ];
      assert.deepEqual(rowsFor(containerName, "zero-target"), expectedZeroRows);
      assert.deepEqual(rowsFor(containerName, "already-complete"), completeBefore);

      psql(containerName, migrationSql);
      assert.deepEqual(rowsFor(containerName, "zero-target"), expectedZeroRows);
      assert.deepEqual(rowsFor(containerName, "already-complete"), completeBefore);

      psql(containerName, `
${insertChapter("eligible-before-partial")}
${insertSlide("eligible-partial-double", "eligible-before-partial", "slide_20_double_diamond_club", "Double", 20)}
${insertSlide("eligible-partial-green", "eligible-before-partial", "slide_21_green_smiley", "Green", 21)}
${insertChapter("partial-target")}
${insertSlide("partial-double", "partial-target", "slide_20_double_diamond_club", "Double", 20)}
${insertSlide("partial-triple", "partial-target", "slide_20a_triple_diamond_club", "Triple", 21)}
${insertSlide("partial-green", "partial-target", "slide_21_green_smiley", "Green", 22)}
`);
      psql(containerName, migrationSql, { expectFailure: true });
      assert.equal(targetCountAndLaterOrder(containerName, "eligible-before-partial"), "0|21");
      psql(containerName, "DELETE FROM \"Chapter\" WHERE \"id\" IN ('eligible-before-partial', 'partial-target');");

      psql(containerName, `
${insertChapter("eligible-before-anchor")}
${insertSlide("eligible-anchor-double", "eligible-before-anchor", "slide_20_double_diamond_club", "Double", 20)}
${insertSlide("eligible-anchor-green", "eligible-before-anchor", "slide_21_green_smiley", "Green", 21)}
${insertChapter("missing-anchor")}
${insertSlide("missing-anchor-green", "missing-anchor", "slide_21_green_smiley", "Green", 21)}
`);
      psql(containerName, migrationSql, { expectFailure: true });
      assert.equal(targetCountAndLaterOrder(containerName, "eligible-before-anchor"), "0|21");
    } finally {
      if (hadDatabaseUrl) {
        process.env.DATABASE_URL = originalDatabaseUrl;
      } else {
        delete process.env.DATABASE_URL;
      }
      if (containerCreated) {
        command("docker", ["rm", "--force", containerName]);
      }
      t.diagnostic(`disposable container created by this test: ${containerCreated}`);
    }
  },
);
