import { readFileSync } from "node:fs";
import { prepareCanonicalRoleDefaultDraft } from "../src/lib/roles/canonical-default-source";
import { createRoleDefaultManifestHash } from "../src/lib/roles/role-default-manifest";

// Native runner:
// TS_NODE_COMPILER_OPTIONS={"module":"CommonJS","moduleResolution":"node"}
// node -r ts-node/register scripts/seed-role-default-version.ts --roles <receipt>
//   --mappings <receipt> --dry-run
// Root release owner alone uses --apply --actor-user-id <live active SA UUID>.
async function main() {
  const args = process.argv.slice(2);
  const allowed = new Set(["--roles", "--mappings", "--actor-user-id", "--dry-run", "--apply"]);
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (!allowed.has(key) || values.has(key) || flags.has(key)) throw new Error(`Unknown or repeated option: ${key}`);
    if (key === "--dry-run" || key === "--apply") flags.add(key);
    else {
      const value = args[++index];
      if (!value || value.startsWith("--")) throw new Error(`Missing value for ${key}`);
      values.set(key, value);
    }
  }
  if (!values.has("--roles") || !values.has("--mappings")) throw new Error("Both approved source receipt paths are required: --roles and --mappings");
  if (flags.has("--dry-run") && flags.has("--apply")) throw new Error("Choose either --dry-run or --apply");
  const source = { roleJson: readFileSync(values.get("--roles")!, "utf8"), mappingJson: readFileSync(values.get("--mappings")!, "utf8") };
  const draft = prepareCanonicalRoleDefaultDraft(source.roleJson, source.mappingJson);
  const summary = { roles: draft.templates.length, enabledRoles: draft.templates.filter((role) => role.isEnabled).length,
    mappings: draft.templates.reduce((sum, role) => sum + role.mappings.length, 0), blueprints: draft.blueprints.length,
    sourceManifestHash: draft.sourceManifestHash, manifestHash: createRoleDefaultManifestHash(draft) };
  if (!flags.has("--apply")) { console.log(JSON.stringify({ mode: "dry-run", ...summary })); return; }
  const actorUserId = values.get("--actor-user-id");
  if (!actorUserId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actorUserId)) throw new Error("--apply requires --actor-user-id with a live active Super Admin UUID");
  if (!process.env.DATABASE_URL) throw new Error("--apply requires an explicitly selected DATABASE_URL");
  const { bootstrapCanonicalRoleDefaults } = await import("../src/lib/roles/role-default-versions");
  const { prisma } = await import("../src/lib/prisma");
  try {
    const initial = await bootstrapCanonicalRoleDefaults(source, actorUserId, prisma);
    console.log(JSON.stringify({ mode: "applied", initialVersionId: initial.versionId, initialVersionNumber: initial.versionNumber, ...summary }));
  } finally { await prisma.$disconnect(); }
}

void main().catch((error: unknown) => {
  // Never echo a connection string, Prisma query payload or credentials.
  console.error(error instanceof Error && !error.message.includes("postgresql://") ? error.message.split("\n")[0] : "Role-default setup failed");
  process.exitCode = 1;
});
