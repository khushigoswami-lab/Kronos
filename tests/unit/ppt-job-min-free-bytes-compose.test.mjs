import { readFileSync, readdirSync } from "node:fs";
import { strict as assert } from "node:assert";
import test from "node:test";

// Docker-free guard for e74b4f1d: the ppt-service free-space reserve keeps its
// 15 GiB default and can be overridden by the deployment environment.
const ROOT = new URL("../../", import.meta.url);
const EXPECTED = ["${PPT_JOB_MIN_FREE_BYTES:-16106127360}"];

function read(name) {
  return readFileSync(new URL(name, ROOT), "utf8");
}

function pptServiceReserveValues(compose) {
  const lines = compose.split(/\r?\n/);
  const start = lines.findIndex((line) => /^  ppt-service:\s*$/.test(line));
  assert.notEqual(start, -1, "ppt-service block not found");
  const values = [];
  for (const line of lines.slice(start + 1)) {
    if (/^ {0,2}[A-Za-z0-9_-]+:/.test(line)) break; // next service or top-level key
    const match = line.match(/^\s*-\s*PPT_JOB_MIN_FREE_BYTES=(.*)$/);
    if (match) values.push(match[1].trim());
  }
  return values;
}

for (const file of ["docker-compose.yml", "docker-compose.prod.yml"]) {
  test(`PPT-MIN-FREE ${file}: ppt-service reserve has the default and accepts an override`, () => {
    assert.deepEqual(pptServiceReserveValues(read(file)), EXPECTED);
  });
}

test("PPT-MIN-FREE no compose file hard-codes the reserve", () => {
  const files = readdirSync(ROOT).filter((name) => /^docker-compose.*\.ya?ml$/.test(name));
  assert.ok(files.includes("docker-compose.yml"), "compose files not found");
  for (const name of files) {
    assert.equal(
      /^\s*-\s*PPT_JOB_MIN_FREE_BYTES=\d+\s*$/m.test(read(name)),
      false,
      `${name} hard-codes PPT_JOB_MIN_FREE_BYTES`,
    );
  }
});
