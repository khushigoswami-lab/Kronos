// Production-server regression: deliberately make the native PDF dependency
// unavailable. No fake DOMMatrix or PDF module replacement is installed.
const assert = require("node:assert/strict");
const Module = require("node:module");
assert.equal(typeof globalThis.DOMMatrix, "undefined");
const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request.startsWith("@napi-rs/canvas")) {
    const error = new Error("Native canvas unavailable in runtime fixture");
    error.code = "MODULE_NOT_FOUND";
    throw error;
  }
  return originalLoad.call(this, request, parent, isMain);
};
