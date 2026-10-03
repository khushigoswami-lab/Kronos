import { lstat, readdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export async function collectNodeUnitTests(directory) {
  const root = resolve(directory);
  if ((await lstat(root)).isSymbolicLink()) return [];
  const files = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || entry.name.toLowerCase() === "node_modules") continue;
    const path = join(root, entry.name);
    if (entry.isDirectory()) files.push(...await collectNodeUnitTests(path));
    else if (entry.isFile() && entry.name.endsWith(".test.mjs")) files.push(path);
  }
  return files.sort();
}

export async function runNodeUnitTests(repositoryRoot) {
  const files = await collectNodeUnitTests(join(repositoryRoot, "tests", "unit"));
  if (!files.length) {
    process.stderr.write("No Node unit test files found.\n");
    return 1;
  }
  process.stdout.write(`Running ${files.length} Node unit test files.\n`);
  return new Promise(resolveExit => {
    const childEnvironment = { ...process.env };
    // A caller may itself be a Node test. The new CLI process must actually run
    // its selected files, not inherit Node's internal "already inside a test" flag.
    delete childEnvironment.NODE_TEST_CONTEXT;
    // Native argv preserves spaces/metacharacters; inherited streams avoid buffering test output.
    const child = spawn(process.execPath, ["--test", ...files], { cwd: repositoryRoot, shell: false, stdio: "inherit", env: childEnvironment });
    child.once("error", () => {
      process.stderr.write("Unable to start the Node unit test process.\n");
      resolveExit(1);
    });
    child.once("close", code => resolveExit(code ?? 1));
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
    process.exitCode = await runNodeUnitTests(repositoryRoot);
  } catch {
    process.stderr.write("Node unit test discovery or execution failed.\n");
    process.exitCode = 1;
  }
}
