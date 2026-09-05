import { TEMPLATE_KEYS, type TemplateKey } from "../src/lib/ppt/template-slots";
import { defaultLayoutDocument, defaultLayoutName } from "../src/lib/ppt/layout-defaults";
import * as fs from "fs";
import * as path from "path";

function generateMigration() {
  let sql = `-- Migration: Backfill rich canonical BNI Master Layouts across all chapters
-- Ensures all 294 slides in presentation decks inherit rich BNI layouts without blank fallbacks.

-- 1. Ensure canonical templateKey mappings on SlideDefinition and RoleSlideMapping
UPDATE "SlideDefinition" SET "templateKey" = 'single_person' WHERE "slideKey" = 'slide_03_success_story';
UPDATE "SlideDefinition" SET "templateKey" = 'multi_person' WHERE "slideKey" IN ('slide_06_gold_sponsor', 'slide_07_silver_sponsors');
UPDATE "SlideDefinition" SET "templateKey" = 'presenter_card' WHERE "slideKey" LIKE 'slide_07%_silver_sponsor_%' AND "templateKey" IS NULL;

UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person' WHERE "slideId" = 'slide_03_success_story';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person' WHERE "slideId" IN ('slide_06_gold_sponsor', 'slide_07_silver_sponsors');

`;

  for (const key of TEMPLATE_KEYS) {
    const doc = defaultLayoutDocument(key);
    const jsonStr = JSON.stringify(doc).replace(/'/g, "''");
    const name = defaultLayoutName(key).replace(/'/g, "''");

    sql += `-- Template: ${key}\n`;
    sql += `UPDATE "MasterLayout"\n`;
    sql += `SET "document" = '${jsonStr}'::jsonb,\n`;
    sql += `    "updatedAt" = NOW()\n`;
    sql += `WHERE ("name" = '${name}' OR "name" ILIKE '%${key}%')\n`;
    sql += `  AND (\n`;
    sql += `    "document" IS NULL\n`;
    sql += `    OR "document"->'slots' IS NULL\n`;
    sql += `    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0\n`;
    sql += `  );\n\n`;

    // Insert missing defaults per chapter
    sql += `INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")\n`;
    sql += `SELECT\n`;
    sql += `  gen_random_uuid()::text,\n`;
    sql += `  c."id",\n`;
    sql += `  '${name}',\n`;
    sql += `  'Default layout for ${key}',\n`;
    sql += `  '${jsonStr}'::jsonb,\n`;
    sql += `  1,\n`;
    sql += `  false,\n`;
    sql += `  NOW(),\n`;
    sql += `  NOW()\n`;
    sql += `FROM "Chapter" c\n`;
    sql += `WHERE NOT EXISTS (\n`;
    sql += `  SELECT 1 FROM "MasterLayout" m\n`;
    sql += `  WHERE m."chapterId" = c."id"\n`;
    sql += `    AND (m."name" = '${name}' OR m."name" ILIKE '%${key}%')\n`;
    sql += `);\n\n`;
  }

  // Update Chapter activeMasterLayoutId and snapshot
  sql += `-- Ensure every chapter has an active master layout and snapshot\n`;
  sql += `UPDATE "Chapter" c\n`;
  sql += `SET "activeMasterLayoutId" = (\n`;
  sql += `  SELECT m."id" FROM "MasterLayout" m\n`;
  sql += `  WHERE m."chapterId" = c."id" AND m."isArchived" = false\n`;
  sql += `  ORDER BY (CASE WHEN m."name" ILIKE '%welcome%' THEN 0 ELSE 1 END), m."createdAt" ASC\n`;
  sql += `  LIMIT 1\n`;
  sql += `)\n`;
  sql += `WHERE c."activeMasterLayoutId" IS NULL\n`;
  sql += `  AND EXISTS (SELECT 1 FROM "MasterLayout" m WHERE m."chapterId" = c."id");\n\n`;

  sql += `UPDATE "Chapter" c\n`;
  sql += `SET "activeLayoutSnapshot" = m."document",\n`;
  sql += `    "activeLayoutAppliedAt" = NOW()\n`;
  sql += `FROM "MasterLayout" m\n`;
  sql += `WHERE c."activeMasterLayoutId" = m."id"\n`;
  sql += `  AND (c."activeLayoutSnapshot" IS NULL OR jsonb_array_length(COALESCE(c."activeLayoutSnapshot"->'slots', '[]'::jsonb)) = 0);\n`;

  const outDir = path.join(process.cwd(), "prisma", "migrations", "20260905140000_backfill_master_layouts_rich_bni");
  fs.mkdirSync(outDir, { recursive: true });
  const targetFile = path.join(outDir, "migration.sql");
  fs.writeFileSync(targetFile, sql);
  console.log("Successfully generated migration:", targetFile, "bytes:", sql.length);
}

generateMigration();
