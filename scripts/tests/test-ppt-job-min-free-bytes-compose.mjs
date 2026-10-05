import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const variable = "PPT_JOB_MIN_FREE_BYTES";
const defaultValue = "16106127360";
const overrideValue = "8053063680";

async function makeComposeEnvironment() {
  const example = await readFile(path.join(root, ".env.example"), "utf8");
  const withoutTarget = example
    .split(/\r?\n/)
    .filter((line) => !line.startsWith(`${variable}=`))
    .join("\n");
  const file = path.join(root, `.ppt-job-min-free-bytes-compose-${process.pid}.env`);
  await writeFile(file, withoutTarget, { encoding: "utf8", flag: "wx" });
  return file;
}

function renderedMinimumFreeBytes(environmentFile, override) {
  const environment = { ...process.env };
  if (override === undefined) delete environment[variable];
  else environment[variable] = override;

  const result = spawnSync(
    "docker",
    [
      "compose",
      "--env-file",
      environmentFile,
      "-f",
      "docker-compose.yml",
      "-f",
      "docker-compose.prod.yml",
      "config",
      "--format",
      "json",
    ],
    { cwd: root, encoding: "utf8", env: environment },
  );
  assert.equal(result.error, undefined, "docker compose must be available for this configuration test");
  assert.equal(result.status, 0, "docker compose config must render the combined configuration");

  const config = JSON.parse(result.stdout);
  const values = config.services?.["ppt-service"]?.environment;
  const actual = Array.isArray(values)
    ? values.find((value) => value.startsWith(`${variable}=`))?.slice(variable.length + 1)
    : values?.[variable];
  assert.equal(typeof actual, "string", `${variable} must reach ppt-service`);
  return actual;
}

test("PPT job free-space floor keeps its default and accepts an explicit deployment override", async () => {
  const environmentFile = await makeComposeEnvironment();
  const dockerEnvironmentFile = path.join(root, ".env.docker");
  const createdDockerEnvironmentFile = !existsSync(dockerEnvironmentFile);

  try {
    if (createdDockerEnvironmentFile) {
      await writeFile(dockerEnvironmentFile, "# temporary compose configuration test fixture\n", {
        encoding: "utf8",
        flag: "wx",
      });
    }

    assert.equal(renderedMinimumFreeBytes(environmentFile), defaultValue);
    assert.equal(renderedMinimumFreeBytes(environmentFile, overrideValue), overrideValue);
  } finally {
    await unlink(environmentFile).catch(() => {});
    if (createdDockerEnvironmentFile) await unlink(dockerEnvironmentFile).catch(() => {});
  }
});
