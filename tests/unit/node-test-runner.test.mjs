import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { collectNodeUnitTests, runNodeUnitTests } from "../../scripts/tests/run-node-unit-tests.mjs";

async function fixture(run) {
  const parent = realpathSync(tmpdir());
  const root = realpathSync(mkdtempSync(join(parent, "bni-node-runner-")));
  try { return await run(root); }
  finally {
    const target = realpathSync(root);
    assert.equal(target, root);
    assert.equal(dirname(target), parent);
    assert.ok(basename(target).startsWith("bni-node-runner-"));
    rmSync(target, { recursive: true });
  }
}

test("collects all recursive .test.mjs files, excluding symlinks and node_modules", () => fixture(async root => {
  const unit = join(root, "tests", "unit");
  mkdirSync(join(unit, "nested space"), { recursive: true });
  mkdirSync(join(unit, "node_modules"), { recursive: true });
  mkdirSync(join(root, "outside"));
  for (const file of [join(unit, "a.test.mjs"), join(unit, "nested space", "b.test.mjs"), join(unit, "ignored.test.js"), join(unit, "node_modules", "hidden.test.mjs"), join(root, "outside", "linked.test.mjs")]) writeFileSync(file, "");
  symlinkSync(join(root, "outside"), join(unit, "linked"), process.platform === "win32" ? "junction" : "dir");
  assert.deepEqual(await collectNodeUnitTests(unit), [join(unit, "a.test.mjs"), join(unit, "nested space", "b.test.mjs")]);
}));

test("native execution accepts shell metacharacters as literal paths and preserves failing exit status", () => fixture(async root => {
  const unit = join(root, "tests", "unit", "space & $(literal)");
  mkdirSync(unit, { recursive: true });
  const file = join(unit, "literal.test.mjs");
  writeFileSync(file, 'import {test} from "node:test"; test("synthetic pass", () => {});');
  assert.equal(await runNodeUnitTests(root), 0);
  writeFileSync(file, 'import {test} from "node:test"; test("intentional fixture failure", () => { throw Error("expected fixture failure"); });');
  assert.equal(await runNodeUnitTests(root), 1);
}));

test("an empty selection is an error, not a successful zero-test run", () => fixture(async root => {
  mkdirSync(join(root, "tests", "unit"), { recursive: true });
  assert.equal(await runNodeUnitTests(root), 1);
}));
