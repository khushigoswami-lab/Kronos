import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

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
const externalPsqlVariable = "TRIPLE_FOUR_DIAMOND_MIGRATION_TEST_PSQL";
const externalDataDirectoryVariable = "TRIPLE_FOUR_DIAMOND_MIGRATION_TEST_DATA_DIRECTORY";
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

const npxCommands = {
  version: {
    args: ["--version"],
    windowsCommand: "npx --version",
  },
  prismaDbPush: {
    args: ["prisma", "db", "push", "--skip-generate"],
    windowsCommand: "npx prisma db push --skip-generate",
  },
};

function runNpx(commandKey, options) {
  const npxCommand = npxCommands[commandKey];
  assert.ok(npxCommand, `unknown npx command: ${commandKey}`);

  if (process.platform === "win32") {
    return run("cmd.exe", ["/d", "/s", "/c", npxCommand.windowsCommand], options);
  }

  return run("npx", npxCommand.args, options);
}

function validateDisposableUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${testUrlVariable} must be a valid PostgreSQL URL`);
  }

  assert.equal(url.protocol, "postgresql:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, testPort);
  assert.equal(url.pathname, `/${testDatabaseName}`);
  assert.equal(url.username, "postgres");
  assert.equal(url.password, testPassword);
  assert.equal(url.hash, "");
  assert.deepEqual([...url.searchParams.entries()], [["schema", "public"]]);
}

function psqlConnectionUrl(prismaUrl) {
  const url = new URL(prismaUrl);
  url.searchParams.delete("schema");
  return url.toString();
}

function validateExternalPsqlPath(value) {
  assert.ok(isAbsolute(value), `${externalPsqlVariable} must be an absolute psql executable path`);
  assert.match(basename(value), /^psql\.exe$/i, `${externalPsqlVariable} must point to psql.exe`);
}

function validateExternalDataDirectory(value) {
  assert.ok(value, `${externalDataDirectoryVariable} is required with ${externalPsqlVariable}`);
  assert.ok(isAbsolute(value), `${externalDataDirectoryVariable} must be an absolute path`);
}

function normalizedDataDirectory(value) {
  const normalized = resolve(value);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

function assertExpectedDataDirectory(actual, expected) {
  assert.equal(
    normalizedDataDirectory(actual),
    normalizedDataDirectory(expected),
    "external runtime data directory did not match the expected portable data directory",
  );
}

function psql(container, sql, { expectFailure = false, expectedError } = {}) {
  const result = externalPsqlPath
    ? command(
      externalPsqlPath,
      ["--dbname", psqlConnectionUrl(testUrl), "-v", "ON_ERROR_STOP=1", "-At"],
      { input: sql },
    )
    : command(
      "docker",
      ["exec", "-i", container, "psql", "-v", "ON_ERROR_STOP=1", "-At", "-U", "postgres", "-d", testDatabaseName],
      { input: sql },
    );

  if (expectFailure) {
    assert.notEqual(result.status, 0, `expected migration failure, got: ${result.stdout}`);
    assert.ok(expectedError, "expected migration failure must name its expected error");
    assert.match(`${result.stderr}\n${result.stdout}`, expectedError);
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

function normalizePsqlRows(output) {
  return output.split(/\r?\n/).filter(Boolean);
}

function rowsFor(container, chapterId) {
  return normalizePsqlRows(psql(
    container,
    `SELECT "slideKey" || '|' || "label" || '|' || "slideType" || '|' || "section" || '|' ||
      "templateKey" || '|' || "displayOrder" || '|' ||
      CASE WHEN "isEnabled" THEN 'true' ELSE 'false' END || '|' ||
      CASE WHEN "isCustom" THEN 'true' ELSE 'false' END || '|' || "config"
     FROM "SlideDefinition"
     WHERE "chapterId" = '${chapterId}'
     ORDER BY "displayOrder", "slideKey";`,
  ));
}

function targetCountAndLaterOrder(container, chapterId) {
  return psql(
    container,
    `SELECT COUNT(*) FILTER (WHERE "slideKey" IN ('slide_20a_triple_diamond_club', 'slide_20b_four_diamonds_club')) ||
      '|' || MAX("displayOrder") FILTER (WHERE "slideKey" = 'slide_21_green_smiley')
     FROM "SlideDefinition" WHERE "chapterId" = '${chapterId}';`,
  );
}

function installProtectedTableAudit(container) {
  psql(container, `
CREATE TABLE "DiamondMigrationWriteAudit" (
  "tableName" TEXT NOT NULL
);

CREATE FUNCTION "auditDiamondMigrationProtectedWrite"()
RETURNS TRIGGER AS $audit$
BEGIN
  INSERT INTO "DiamondMigrationWriteAudit" ("tableName") VALUES (TG_TABLE_NAME);
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$audit$ LANGUAGE plpgsql;

CREATE TRIGGER "auditDiamondMigrationMember"
AFTER INSERT OR UPDATE OR DELETE ON "Member"
FOR EACH ROW EXECUTE FUNCTION "auditDiamondMigrationProtectedWrite"();

CREATE TRIGGER "auditDiamondMigrationRawActivityData"
AFTER INSERT OR UPDATE OR DELETE ON "RawActivityData"
FOR EACH ROW EXECUTE FUNCTION "auditDiamondMigrationProtectedWrite"();

CREATE TRIGGER "auditDiamondMigrationMonthlyScore"
AFTER INSERT OR UPDATE OR DELETE ON "MonthlyScore"
FOR EACH ROW EXECUTE FUNCTION "auditDiamondMigrationProtectedWrite"();
`);
}

function protectedTableWrites(container) {
  return normalizePsqlRows(psql(
    container,
    "SELECT \"tableName\" FROM \"DiamondMigrationWriteAudit\" ORDER BY \"tableName\";",
  ));
}

function resetExternalTaskSchema() {
  psql(
    undefined,
    'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;',
  );
}

function resetExternalTaskSchemaIfVerified(externalRuntimeVerified) {
  if (!externalRuntimeVerified) {
    return false;
  }
  resetExternalTaskSchema();
  return true;
}

function verifyExternalPortableRuntime() {
  let actualDataDirectory;
  let currentDatabase;
  let serverVersionNumber;
  try {
    actualDataDirectory = psql(undefined, "SHOW data_directory;");
    currentDatabase = psql(undefined, "SELECT current_database();");
    serverVersionNumber = psql(undefined, "SHOW server_version_num;");
  } catch (error) {
    throw new Error(
      `external PostgreSQL validation could not connect to required task database ${testDatabaseName}; create it before the test: ${error.message}`,
    );
  }

  assertExpectedDataDirectory(actualDataDirectory, externalDataDirectory);
  assert.equal(currentDatabase, testDatabaseName, "external runtime connected to an unexpected database");
  assert.equal(
    Math.floor(Number(serverVersionNumber) / 10000),
    16,
    "external runtime must be PostgreSQL 16",
  );
}

test("migration harness launches npx through a Windows-aware launcher", () => {
  assert.match(runNpx("version"), /^\d+\.\d+\.\d+/);
});

test("disposable migration URL accepts only the Docker-bound IPv4 loopback address", () => {
  for (const hostname of ["localhost", "[::1]"]) {
    assert.throws(
      () => validateDisposableUrl(
        `postgresql://postgres:${testPassword}@${hostname}:${testPort}/${testDatabaseName}?schema=public`,
      ),
      /Expected values to be strictly equal/,
    );
  }
});

test("disposable migration URL permits only one schema=public query parameter and no fragment", () => {
  const base = `postgresql://postgres:${testPassword}@127.0.0.1:${testPort}/${testDatabaseName}`;
  for (const suffix of [
    "?schema=public&schema=public",
    "?schema=public&sslmode=disable",
    "?schema=public#not-allowed",
  ]) {
    assert.throws(() => validateDisposableUrl(`${base}${suffix}`));
  }
});

test("external migration runtime requires an absolute psql executable path", () => {
  assert.throws(
    () => validateExternalPsqlPath("psql.exe"),
    /absolute psql executable path/,
  );
});

test("external runtime data directory comparison is exact after Windows path normalization", () => {
  const expected = join(process.cwd(), "portable-postgres-data");
  const matchingActual = process.platform === "win32" ? expected.toUpperCase() : expected;
  assert.doesNotThrow(() => assertExpectedDataDirectory(matchingActual, expected));
  assert.throws(
    () => assertExpectedDataDirectory(join(process.cwd(), "other-postgres-data"), expected),
    /expected portable data directory/,
  );
});

test("unverified external runtime cannot reset the task schema", () => {
  assert.equal(resetExternalTaskSchemaIfVerified(false), false);
});

test("psql row parsing normalizes Windows CRLF output", () => {
  assert.deepEqual(normalizePsqlRows("first\r\nsecond\r\n"), ["first", "second"]);
});

test("external psql URL removes Prisma's schema-only connection parameter", () => {
  const prismaUrl = `postgresql://postgres:${testPassword}@127.0.0.1:${testPort}/${testDatabaseName}?schema=public`;
  assert.equal(
    psqlConnectionUrl(prismaUrl),
    `postgresql://postgres:${testPassword}@127.0.0.1:${testPort}/${testDatabaseName}`,
  );
});

const testUrl = process.env[testUrlVariable];
const externalPsqlPath = process.env[externalPsqlVariable];
const externalDataDirectory = process.env[externalDataDirectoryVariable];

test(
  "Diamond migration executes atomically against an opt-in disposable PostgreSQL database",
  { skip: !testUrl && !externalPsqlPath && !externalDataDirectory && `${testUrlVariable} is not set` },
  async (t) => {
    validateDisposableUrl(testUrl);
    if (externalPsqlPath) {
      validateExternalPsqlPath(externalPsqlPath);
      validateExternalDataDirectory(externalDataDirectory);
    }
    // This reads the artifact solely to supply psql with the SQL it executes.
    const migrationSql = readFileSync(migrationPath, "utf8");
    const hadDatabaseUrl = Object.hasOwn(process.env, "DATABASE_URL");
    const originalDatabaseUrl = process.env.DATABASE_URL;
    let containerCreated = false;
    let externalRuntimeVerified = false;
    let testError;

    try {
      if (externalPsqlPath) {
        verifyExternalPortableRuntime();
        externalRuntimeVerified = true;
        resetExternalTaskSchemaIfVerified(externalRuntimeVerified);
        t.diagnostic(`using external psql runtime: ${externalPsqlPath}`);
      } else {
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
      }

      runNpx("prismaDbPush", {
        env: { ...process.env, DATABASE_URL: testUrl },
      });
      installProtectedTableAudit(containerName);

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
        "slide_20_double_diamond_club|Double Diamond Club Members|RULES_BASED|Clubs & Recognition|multi_person|20|true|false|{}",
        "slide_20a_triple_diamond_club|Triple Diamond Club Members (18-23 lifetime sponsors)|RULES_BASED|Clubs & Recognition|multi_person|21|true|false|{}",
        "slide_20b_four_diamonds_club|Four Diamonds Club Members (24+ lifetime sponsors)|RULES_BASED|Clubs & Recognition|multi_person|22|true|false|{}",
        "slide_21_green_smiley|Green Smiley Members|RULES_BASED|Clubs & Recognition|multi_person|23|true|false|{}",
      ];
      assert.deepEqual(rowsFor(containerName, "zero-target"), expectedZeroRows);
      assert.deepEqual(rowsFor(containerName, "already-complete"), completeBefore);
      assert.deepEqual(protectedTableWrites(containerName), []);

      psql(containerName, migrationSql);
      assert.deepEqual(rowsFor(containerName, "zero-target"), expectedZeroRows);
      assert.deepEqual(rowsFor(containerName, "already-complete"), completeBefore);
      assert.deepEqual(protectedTableWrites(containerName), []);

      psql(containerName, `
${insertChapter("eligible-before-partial")}
${insertSlide("eligible-partial-double", "eligible-before-partial", "slide_20_double_diamond_club", "Double", 20)}
${insertSlide("eligible-partial-green", "eligible-before-partial", "slide_21_green_smiley", "Green", 21)}
${insertChapter("partial-target")}
${insertSlide("partial-double", "partial-target", "slide_20_double_diamond_club", "Double", 20)}
${insertSlide("partial-triple", "partial-target", "slide_20a_triple_diamond_club", "Triple", 21)}
${insertSlide("partial-green", "partial-target", "slide_21_green_smiley", "Green", 22)}
`);
      psql(containerName, migrationSql, {
        expectFailure: true,
        expectedError: /Partial Diamond club seed/,
      });
      assert.equal(targetCountAndLaterOrder(containerName, "eligible-before-partial"), "0|21");
      psql(containerName, "DELETE FROM \"Chapter\" WHERE \"id\" IN ('eligible-before-partial', 'partial-target');");

      psql(containerName, `
${insertChapter("eligible-before-anchor")}
${insertSlide("eligible-anchor-double", "eligible-before-anchor", "slide_20_double_diamond_club", "Double", 20)}
${insertSlide("eligible-anchor-green", "eligible-before-anchor", "slide_21_green_smiley", "Green", 21)}
${insertChapter("missing-anchor")}
${insertSlide("missing-anchor-green", "missing-anchor", "slide_21_green_smiley", "Green", 21)}
`);
      psql(containerName, migrationSql, {
        expectFailure: true,
        expectedError: /missing slide_20_double_diamond_club/,
      });
      assert.equal(targetCountAndLaterOrder(containerName, "eligible-before-anchor"), "0|21");
    } catch (error) {
      testError = error;
      throw error;
    } finally {
      if (hadDatabaseUrl) {
        process.env.DATABASE_URL = originalDatabaseUrl;
      } else {
        delete process.env.DATABASE_URL;
      }
      let cleanupError;
      if (externalPsqlPath && externalRuntimeVerified) {
        try {
          resetExternalTaskSchemaIfVerified(externalRuntimeVerified);
        } catch (error) {
          cleanupError = error;
        }
      } else if (containerCreated) {
        try {
          run("docker", ["rm", "--force", containerName]);
        } catch (error) {
          cleanupError = error;
        }
      }
      t.diagnostic(`disposable container created by this test: ${containerCreated}`);
      if (cleanupError && testError) {
        t.diagnostic(`disposable container cleanup failed after test failure: ${cleanupError.message}`);
      }
      if (cleanupError && !testError) {
        throw cleanupError;
      }
    }
  },
);
