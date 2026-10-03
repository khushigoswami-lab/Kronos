import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({
  module: "CommonJS",
  moduleResolution: "node",
});

const require = createRequire(import.meta.url);
require("ts-node/register");

const {
  shouldRemoveOwnedDockerContainer,
} = require("../support/owned-docker-fixture.ts");

const ownerLabel = "mr-s2-navigation-browser-1234";

test("a name collision that prevents fixture creation cannot trigger cleanup", () => {
  assert.equal(
    shouldRemoveOwnedDockerContainer(undefined, ownerLabel, ownerLabel),
    false,
  );
});

test("cleanup requires the created container ID and its matching ownership label", () => {
  assert.equal(
    shouldRemoveOwnedDockerContainer("created-container-id", "another-fixture", ownerLabel),
    false,
  );
  assert.equal(
    shouldRemoveOwnedDockerContainer("created-container-id", ownerLabel, ownerLabel),
    true,
  );
});
