-- Migration: Backfill rich canonical BNI Master Layouts across all chapters
-- Ensures all 294 slides in presentation decks inherit rich BNI layouts without blank fallbacks.

-- 1. Ensure canonical templateKey mappings on SlideDefinition and RoleSlideMapping
UPDATE "SlideDefinition" SET "templateKey" = 'single_person' WHERE "slideKey" = 'slide_03_success_story';
UPDATE "SlideDefinition" SET "templateKey" = 'multi_person' WHERE "slideKey" IN ('slide_06_gold_sponsor', 'slide_07_silver_sponsors');
UPDATE "SlideDefinition" SET "templateKey" = 'presenter_card' WHERE "slideKey" LIKE 'slide_07%_silver_sponsor_%' AND "templateKey" IS NULL;

UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person' WHERE "slideId" = 'slide_03_success_story';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person' WHERE "slideId" IN ('slide_06_gold_sponsor', 'slide_07_silver_sponsors');

-- Template: multi_person
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"multi_person","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Silver Sponsors","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photos","label":"Members Grid","photoShape":"circle","photoCount":6,"bbox":{"x":0.85,"y":1.5,"w":11.6,"h":4.8}},{"id":"slot-names","kind":"names","name":"names","label":"Names & Companies","defaultFont":{"family":"Calibri","size":16,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.85,"y":1.5,"w":11.6,"h":4.8}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — multi_person' OR "name" ILIKE '%multi_person%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — multi_person',
  'Default layout for multi_person',
  '{"version":1,"templateKey":"multi_person","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Silver Sponsors","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photos","label":"Members Grid","photoShape":"circle","photoCount":6,"bbox":{"x":0.85,"y":1.5,"w":11.6,"h":4.8}},{"id":"slot-names","kind":"names","name":"names","label":"Names & Companies","defaultFont":{"family":"Calibri","size":16,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.85,"y":1.5,"w":11.6,"h":4.8}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — multi_person' OR m."name" ILIKE '%multi_person%')
);

-- Template: single_person
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"single_person","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":5,"y":1.45,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Slide Title","text":"Success Story","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Member Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.55,"y":1.5,"w":3.8,"h":4.5}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":5,"y":1.55,"w":7.5,"h":0.95}},{"id":"slot-subtitle","kind":"subtitle","name":"category","label":"Category","text":"Category / Classification","defaultFont":{"family":"Calibri","size":24,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":5,"y":2.6,"w":7.5,"h":0.7}},{"id":"slot-body","kind":"body","name":"company","label":"Company","text":"Company Name","defaultFont":{"family":"Calibri","size":18,"weight":400,"color":"#C8102E"},"bbox":{"x":5,"y":3.4,"w":7.5,"h":0.8}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — single_person' OR "name" ILIKE '%single_person%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — single_person',
  'Default layout for single_person',
  '{"version":1,"templateKey":"single_person","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":5,"y":1.45,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Slide Title","text":"Success Story","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Member Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.55,"y":1.5,"w":3.8,"h":4.5}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":5,"y":1.55,"w":7.5,"h":0.95}},{"id":"slot-subtitle","kind":"subtitle","name":"category","label":"Category","text":"Category / Classification","defaultFont":{"family":"Calibri","size":24,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":5,"y":2.6,"w":7.5,"h":0.7}},{"id":"slot-body","kind":"body","name":"company","label":"Company","text":"Company Name","defaultFont":{"family":"Calibri","size":18,"weight":400,"color":"#C8102E"},"bbox":{"x":5,"y":3.4,"w":7.5,"h":0.8}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — single_person' OR m."name" ILIKE '%single_person%')
);

-- Template: side_by_side
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"side_by_side","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Side by Side","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.2,"w":12.333,"h":0.8}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.8,"y":1.5,"w":5,"h":5}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":6.5,"y":1.8,"w":6,"h":1}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — side_by_side' OR "name" ILIKE '%side_by_side%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — side_by_side',
  'Default layout for side_by_side',
  '{"version":1,"templateKey":"side_by_side","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Side by Side","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.2,"w":12.333,"h":0.8}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.8,"y":1.5,"w":5,"h":5}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":6.5,"y":1.8,"w":6,"h":1}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — side_by_side' OR m."name" ILIKE '%side_by_side%')
);

-- Template: presenter_card
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"presenter_card","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":4.9,"y":4.5,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-subtitle","kind":"subtitle","name":"role","label":"Role / Designation","text":"Role / Designation","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":4.79,"y":2.85,"w":7.5,"h":1.2}},{"id":"slot-names","kind":"names","name":"name","label":"Presenter Name","defaultFont":{"family":"Calibri","size":28,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — presenter_card' OR "name" ILIKE '%presenter_card%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — presenter_card',
  'Default layout for presenter_card',
  '{"version":1,"templateKey":"presenter_card","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":4.9,"y":4.5,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-subtitle","kind":"subtitle","name":"role","label":"Role / Designation","text":"Role / Designation","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":4.79,"y":2.85,"w":7.5,"h":1.2}},{"id":"slot-names","kind":"names","name":"name","label":"Presenter Name","defaultFont":{"family":"Calibri","size":28,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — presenter_card' OR m."name" ILIKE '%presenter_card%')
);

-- Template: champion
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"champion","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":4.79,"y":4.5,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title-top","kind":"title","name":"header","label":"Slide Title","text":"Champion of the Month","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-title","kind":"title","name":"award","label":"Award Category","text":"Award Category","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":4.79,"y":3.47,"w":7.5,"h":0.75}},{"id":"slot-names","kind":"names","name":"name","label":"Champion Name","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — champion' OR "name" ILIKE '%champion%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — champion',
  'Default layout for champion',
  '{"version":1,"templateKey":"champion","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":4.79,"y":4.5,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title-top","kind":"title","name":"header","label":"Slide Title","text":"Champion of the Month","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-title","kind":"title","name":"award","label":"Award Category","text":"Award Category","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":4.79,"y":3.47,"w":7.5,"h":0.75}},{"id":"slot-names","kind":"names","name":"name","label":"Champion Name","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — champion' OR m."name" ILIKE '%champion%')
);

-- Template: sponsor
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"sponsor","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":4.79,"y":4.5,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Title Sponsor","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-body","kind":"body","name":"company","label":"Company","text":"Company Name","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"bbox":{"x":4.79,"y":3.47,"w":7.5,"h":0.75}},{"id":"slot-names","kind":"names","name":"name","label":"Sponsor Name","defaultFont":{"family":"Calibri","size":28,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — sponsor' OR "name" ILIKE '%sponsor%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — sponsor',
  'Default layout for sponsor',
  '{"version":1,"templateKey":"sponsor","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":4.79,"y":4.5,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Title Sponsor","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-body","kind":"body","name":"company","label":"Company","text":"Company Name","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"bbox":{"x":4.79,"y":3.47,"w":7.5,"h":0.75}},{"id":"slot-names","kind":"names","name":"name","label":"Sponsor Name","defaultFont":{"family":"Calibri","size":28,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — sponsor' OR m."name" ILIKE '%sponsor%')
);

-- Template: visitor_welcome
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"visitor_welcome","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"bni-table","type":"table","bbox":{"x":1.5,"y":1.5,"w":10.333,"h":3.9},"rows":5,"cols":3,"colWidths":[1,5,4.333],"rowHeights":[0.65,0.65,0.65,0.65,0.65],"borderColor":"#E2E8F0","borderWidth":1,"cells":[[{"text":"#","font":{"family":"Calibri","size":16,"weight":700,"color":"#FFFFFF"},"fill":{"type":"solid","color":"#C8102E"},"align":"center","verticalAlign":"middle"},{"text":"Visitor Name","font":{"family":"Calibri","size":16,"weight":700,"color":"#FFFFFF"},"fill":{"type":"solid","color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"text":"Invited By","font":{"family":"Calibri","size":16,"weight":700,"color":"#FFFFFF"},"fill":{"type":"solid","color":"#C8102E"},"align":"left","verticalAlign":"middle"}],[{"text":"1","font":{"family":"Calibri","size":14,"weight":400,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":400,"color":"#555555"},"align":"left","verticalAlign":"middle"}],[{"text":"2","font":{"family":"Calibri","size":14,"weight":400,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":400,"color":"#555555"},"align":"left","verticalAlign":"middle"}],[{"text":"3","font":{"family":"Calibri","size":14,"weight":400,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":400,"color":"#555555"},"align":"left","verticalAlign":"middle"}],[{"text":"4","font":{"family":"Calibri","size":14,"weight":400,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":400,"color":"#555555"},"align":"left","verticalAlign":"middle"}]]}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Welcome Visitors","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Visitors List","photoShape":"circle","bbox":{"x":1.5,"y":1.5,"w":10.333,"h":3.9}},{"id":"slot-names","kind":"names","name":"name","label":"Visitor Names","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":1.5,"y":1.5,"w":10.333,"h":3.9}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — visitor_welcome' OR "name" ILIKE '%visitor_welcome%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — visitor_welcome',
  'Default layout for visitor_welcome',
  '{"version":1,"templateKey":"visitor_welcome","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"bni-table","type":"table","bbox":{"x":1.5,"y":1.5,"w":10.333,"h":3.9},"rows":5,"cols":3,"colWidths":[1,5,4.333],"rowHeights":[0.65,0.65,0.65,0.65,0.65],"borderColor":"#E2E8F0","borderWidth":1,"cells":[[{"text":"#","font":{"family":"Calibri","size":16,"weight":700,"color":"#FFFFFF"},"fill":{"type":"solid","color":"#C8102E"},"align":"center","verticalAlign":"middle"},{"text":"Visitor Name","font":{"family":"Calibri","size":16,"weight":700,"color":"#FFFFFF"},"fill":{"type":"solid","color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"text":"Invited By","font":{"family":"Calibri","size":16,"weight":700,"color":"#FFFFFF"},"fill":{"type":"solid","color":"#C8102E"},"align":"left","verticalAlign":"middle"}],[{"text":"1","font":{"family":"Calibri","size":14,"weight":400,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":400,"color":"#555555"},"align":"left","verticalAlign":"middle"}],[{"text":"2","font":{"family":"Calibri","size":14,"weight":400,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":400,"color":"#555555"},"align":"left","verticalAlign":"middle"}],[{"text":"3","font":{"family":"Calibri","size":14,"weight":400,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":400,"color":"#555555"},"align":"left","verticalAlign":"middle"}],[{"text":"4","font":{"family":"Calibri","size":14,"weight":400,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"text":"—","font":{"family":"Calibri","size":14,"weight":400,"color":"#555555"},"align":"left","verticalAlign":"middle"}]]}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Welcome Visitors","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Visitors List","photoShape":"circle","bbox":{"x":1.5,"y":1.5,"w":10.333,"h":3.9}},{"id":"slot-names","kind":"names","name":"name","label":"Visitor Names","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":1.5,"y":1.5,"w":10.333,"h":3.9}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — visitor_welcome' OR m."name" ILIKE '%visitor_welcome%')
);

-- Template: mentor_card
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"mentor_card","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":4.79,"y":4.5,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Mentor Coordinator","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-subtitle","kind":"subtitle","name":"role","label":"Role","text":"Role / Designation","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":4.79,"y":3.47,"w":7.5,"h":0.75}},{"id":"slot-names","kind":"names","name":"name","label":"Coordinator Name","defaultFont":{"family":"Calibri","size":28,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — mentor_card' OR "name" ILIKE '%mentor_card%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — mentor_card',
  'Default layout for mentor_card',
  '{"version":1,"templateKey":"mentor_card","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"accent-bar","type":"rect","bbox":{"x":4.79,"y":4.5,"w":0.84,"h":0.05},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Mentor Coordinator","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.35,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-subtitle","kind":"subtitle","name":"role","label":"Role","text":"Role / Designation","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"align":"left","bbox":{"x":4.79,"y":3.47,"w":7.5,"h":0.75}},{"id":"slot-names","kind":"names","name":"name","label":"Coordinator Name","defaultFont":{"family":"Calibri","size":28,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — mentor_card' OR m."name" ILIKE '%mentor_card%')
);

-- Template: stats
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"stats","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Metric Title","text":"Total Metric","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"metric","label":"Metric Value & Label","text":"0\nMetric Summary","defaultFont":{"family":"Calibri","size":60,"weight":700,"color":"#C8102E"},"bbox":{"x":0.5,"y":1.8,"w":12.333,"h":4.3}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — stats' OR "name" ILIKE '%stats%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — stats',
  'Default layout for stats',
  '{"version":1,"templateKey":"stats","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Metric Title","text":"Total Metric","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"metric","label":"Metric Value & Label","text":"0\nMetric Summary","defaultFont":{"family":"Calibri","size":60,"weight":700,"color":"#C8102E"},"bbox":{"x":0.5,"y":1.8,"w":12.333,"h":4.3}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — stats' OR m."name" ILIKE '%stats%')
);

-- Template: member_stats
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"member_stats","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Member Performance","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}},{"id":"slot-body","kind":"body","name":"metric","label":"Metric","text":"0","defaultFont":{"family":"Calibri","size":60,"weight":700,"color":"#C8102E"},"bbox":{"x":4.79,"y":1.8,"w":7.5,"h":2.5}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — member_stats' OR "name" ILIKE '%member_stats%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — member_stats',
  'Default layout for member_stats',
  '{"version":1,"templateKey":"member_stats","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Member Performance","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}},{"id":"slot-body","kind":"body","name":"metric","label":"Metric","text":"0","defaultFont":{"family":"Calibri","size":60,"weight":700,"color":"#C8102E"},"bbox":{"x":4.79,"y":1.8,"w":7.5,"h":2.5}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — member_stats' OR m."name" ILIKE '%member_stats%')
);

-- Template: person_stats
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"person_stats","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Member Performance","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}},{"id":"slot-body","kind":"body","name":"metric","label":"Metric","text":"0","defaultFont":{"family":"Calibri","size":60,"weight":700,"color":"#C8102E"},"bbox":{"x":4.79,"y":1.8,"w":7.5,"h":2.5}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — person_stats' OR "name" ILIKE '%person_stats%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — person_stats',
  'Default layout for person_stats',
  '{"version":1,"templateKey":"person_stats","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Member Performance","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.63,"y":1.32,"w":3.62,"h":4.87}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":4.79,"y":4.62,"w":7.5,"h":0.6}},{"id":"slot-body","kind":"body","name":"metric","label":"Metric","text":"0","defaultFont":{"family":"Calibri","size":60,"weight":700,"color":"#C8102E"},"bbox":{"x":4.79,"y":1.8,"w":7.5,"h":2.5}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — person_stats' OR m."name" ILIKE '%person_stats%')
);

-- Template: big_value
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"big_value","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-body","kind":"body","name":"metric","label":"Metric Value & Label","text":"0\nMetric Label","defaultFont":{"family":"Calibri","size":80,"weight":700,"color":"#C8102E"},"bbox":{"x":0.5,"y":1.8,"w":12.333,"h":4.3}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — big_value' OR "name" ILIKE '%big_value%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — big_value',
  'Default layout for big_value',
  '{"version":1,"templateKey":"big_value","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-body","kind":"body","name":"metric","label":"Metric Value & Label","text":"0\nMetric Label","defaultFont":{"family":"Calibri","size":80,"weight":700,"color":"#C8102E"},"bbox":{"x":0.5,"y":1.8,"w":12.333,"h":4.3}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — big_value' OR m."name" ILIKE '%big_value%')
);

-- Template: welcome
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"welcome","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"bni-welcome-text","type":"text","bbox":{"x":2.5,"y":0.8,"w":8.333,"h":0.8},"text":"WELCOME TO","font":{"family":"Calibri","size":40,"weight":700,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"id":"bni-center-logo","type":"image","bbox":{"x":3.666,"y":1.45,"w":6,"h":3.2},"assetId":"_seed/bni-logo"}],"slots":[{"id":"slot-body","kind":"body","name":"date","label":"Meeting Date","text":"Meeting Date / Details","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"bbox":{"x":2.5,"y":4.85,"w":8.333,"h":0.7}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — welcome' OR ("name" ILIKE '%welcome%' AND "name" NOT ILIKE '%visitor%'))
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — welcome',
  'Default layout for welcome',
  '{"version":1,"templateKey":"welcome","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"bni-welcome-text","type":"text","bbox":{"x":2.5,"y":0.8,"w":8.333,"h":0.8},"text":"WELCOME TO","font":{"family":"Calibri","size":40,"weight":700,"color":"#222222"},"align":"center","verticalAlign":"middle"},{"id":"bni-center-logo","type":"image","bbox":{"x":3.666,"y":1.45,"w":6,"h":3.2},"assetId":"_seed/bni-logo"}],"slots":[{"id":"slot-body","kind":"body","name":"date","label":"Meeting Date","text":"Meeting Date / Details","defaultFont":{"family":"Calibri","size":32,"weight":700,"color":"#222222"},"bbox":{"x":2.5,"y":4.85,"w":8.333,"h":0.7}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — welcome' OR (m."name" ILIKE '%welcome%' AND m."name" NOT ILIKE '%visitor%'))
);

-- Template: text_content
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"text_content","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"content-card","type":"rect","bbox":{"x":1,"y":1.5,"w":11.333,"h":5},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Text Content","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Content","text":"Slide Content","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":1,"y":1.5,"w":11.333,"h":5}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — text_content' OR "name" ILIKE '%text_content%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — text_content',
  'Default layout for text_content',
  '{"version":1,"templateKey":"text_content","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"content-card","type":"rect","bbox":{"x":1,"y":1.5,"w":11.333,"h":5},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Text Content","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Content","text":"Slide Content","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":1,"y":1.5,"w":11.333,"h":5}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — text_content' OR m."name" ILIKE '%text_content%')
);

-- Template: title_only
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"title_only","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Slide Title","defaultFont":{"family":"Calibri","size":54,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":1,"y":2.2,"w":11.333,"h":2.5}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — title_only' OR "name" ILIKE '%title_only%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — title_only',
  'Default layout for title_only',
  '{"version":1,"templateKey":"title_only","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Slide Title","defaultFont":{"family":"Calibri","size":54,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":1,"y":2.2,"w":11.333,"h":2.5}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — title_only' OR m."name" ILIKE '%title_only%')
);

-- Template: i_have
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"i_have","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"item-1","type":"text","bbox":{"x":2,"y":2,"w":9.33,"h":0.7},"text":"Done ____ 1-2-1s","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"item-2","type":"text","bbox":{"x":2,"y":2.85,"w":9.33,"h":0.7},"text":"____ Referrals","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"item-3","type":"text","bbox":{"x":2,"y":3.7,"w":9.33,"h":0.7},"text":"____ Testimonials","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"item-4","type":"text","bbox":{"x":2,"y":4.55,"w":9.33,"h":0.7},"text":"____ Visitors","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"item-5","type":"text","bbox":{"x":2,"y":5.4,"w":9.33,"h":0.7},"text":"____ Thank you slips","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Referrals & Testimonials","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"checklist","label":"Checklist","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":2,"y":1,"w":9.33,"h":5.2}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — i_have' OR "name" ILIKE '%i_have%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — i_have',
  'Default layout for i_have',
  '{"version":1,"templateKey":"i_have","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"item-1","type":"text","bbox":{"x":2,"y":2,"w":9.33,"h":0.7},"text":"Done ____ 1-2-1s","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"item-2","type":"text","bbox":{"x":2,"y":2.85,"w":9.33,"h":0.7},"text":"____ Referrals","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"item-3","type":"text","bbox":{"x":2,"y":3.7,"w":9.33,"h":0.7},"text":"____ Testimonials","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"item-4","type":"text","bbox":{"x":2,"y":4.55,"w":9.33,"h":0.7},"text":"____ Visitors","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"item-5","type":"text","bbox":{"x":2,"y":5.4,"w":9.33,"h":0.7},"text":"____ Thank you slips","font":{"family":"Calibri","size":28,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Referrals & Testimonials","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"checklist","label":"Checklist","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":2,"y":1,"w":9.33,"h":5.2}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — i_have' OR m."name" ILIKE '%i_have%')
);

-- Template: ethics
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"ethics","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"bullet-1","type":"rect","bbox":{"x":0.8,"y":1.5,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-1","type":"text","bbox":{"x":1.4,"y":1.4,"w":10.5,"h":0.55},"text":"I will provide the quality of services at the prices that I have quoted.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-2","type":"rect","bbox":{"x":0.8,"y":2.1999999999999997,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-2","type":"text","bbox":{"x":1.4,"y":2.0999999999999996,"w":10.5,"h":0.55},"text":"I will be truthful with the members and their referrals.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-3","type":"rect","bbox":{"x":0.8,"y":2.9,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-3","type":"text","bbox":{"x":1.4,"y":2.8,"w":10.5,"h":0.55},"text":"I will build goodwill and trust among members and their referrals.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-4","type":"rect","bbox":{"x":0.8,"y":3.5999999999999996,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-4","type":"text","bbox":{"x":1.4,"y":3.4999999999999996,"w":10.5,"h":0.55},"text":"I will take responsibility for following up on the referrals I receive.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-5","type":"rect","bbox":{"x":0.8,"y":4.299999999999999,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-5","type":"text","bbox":{"x":1.4,"y":4.199999999999999,"w":10.5,"h":0.55},"text":"I will live up to the ethical standards of my profession.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-6","type":"rect","bbox":{"x":0.8,"y":5,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-6","type":"text","bbox":{"x":1.4,"y":4.9,"w":10.5,"h":0.55},"text":"I will display a positive and supportive attitude with BNI members.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"BNI Code of Ethics","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Ethics Items","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":0.8,"y":1.4,"w":11.2,"h":4.8}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — ethics' OR "name" ILIKE '%ethics%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — ethics',
  'Default layout for ethics',
  '{"version":1,"templateKey":"ethics","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"bullet-1","type":"rect","bbox":{"x":0.8,"y":1.5,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-1","type":"text","bbox":{"x":1.4,"y":1.4,"w":10.5,"h":0.55},"text":"I will provide the quality of services at the prices that I have quoted.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-2","type":"rect","bbox":{"x":0.8,"y":2.1999999999999997,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-2","type":"text","bbox":{"x":1.4,"y":2.0999999999999996,"w":10.5,"h":0.55},"text":"I will be truthful with the members and their referrals.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-3","type":"rect","bbox":{"x":0.8,"y":2.9,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-3","type":"text","bbox":{"x":1.4,"y":2.8,"w":10.5,"h":0.55},"text":"I will build goodwill and trust among members and their referrals.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-4","type":"rect","bbox":{"x":0.8,"y":3.5999999999999996,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-4","type":"text","bbox":{"x":1.4,"y":3.4999999999999996,"w":10.5,"h":0.55},"text":"I will take responsibility for following up on the referrals I receive.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-5","type":"rect","bbox":{"x":0.8,"y":4.299999999999999,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-5","type":"text","bbox":{"x":1.4,"y":4.199999999999999,"w":10.5,"h":0.55},"text":"I will live up to the ethical standards of my profession.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"},{"id":"bullet-6","type":"rect","bbox":{"x":0.8,"y":5,"w":0.35,"h":0.25},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.05},{"id":"item-6","type":"text","bbox":{"x":1.4,"y":4.9,"w":10.5,"h":0.55},"text":"I will display a positive and supportive attitude with BNI members.","font":{"family":"Calibri","size":20,"weight":600,"color":"#222222"},"align":"left","verticalAlign":"middle"}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"BNI Code of Ethics","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Ethics Items","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":0.8,"y":1.4,"w":11.2,"h":4.8}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — ethics' OR m."name" ILIKE '%ethics%')
);

-- Template: core_values
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"core_values","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"val-card-1","type":"rect","bbox":{"x":1,"y":1.5,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-1","type":"text","bbox":{"x":1.3,"y":1.5,"w":4.7,"h":0.9},"text":"Givers Gain®","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-2","type":"rect","bbox":{"x":1,"y":2.7,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-2","type":"text","bbox":{"x":1.3,"y":2.7,"w":4.7,"h":0.9},"text":"Building Relationships","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-3","type":"rect","bbox":{"x":1,"y":3.9,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-3","type":"text","bbox":{"x":1.3,"y":3.9,"w":4.7,"h":0.9},"text":"Lifelong Learning","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-4","type":"rect","bbox":{"x":1,"y":5.1,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-4","type":"text","bbox":{"x":1.3,"y":5.1,"w":4.7,"h":0.9},"text":"Traditions + Innovation","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-5","type":"rect","bbox":{"x":7,"y":1.5,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-5","type":"text","bbox":{"x":7.3,"y":1.5,"w":4.7,"h":0.9},"text":"Positive Attitude","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-6","type":"rect","bbox":{"x":7,"y":2.7,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-6","type":"text","bbox":{"x":7.3,"y":2.7,"w":4.7,"h":0.9},"text":"Accountability","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-7","type":"rect","bbox":{"x":7,"y":3.9,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-7","type":"text","bbox":{"x":7.3,"y":3.9,"w":4.7,"h":0.9},"text":"Recognition","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Our Core Values","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Core Values","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":1,"y":1.5,"w":11.3,"h":4.8}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — core_values' OR "name" ILIKE '%core_values%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — core_values',
  'Default layout for core_values',
  '{"version":1,"templateKey":"core_values","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"val-card-1","type":"rect","bbox":{"x":1,"y":1.5,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-1","type":"text","bbox":{"x":1.3,"y":1.5,"w":4.7,"h":0.9},"text":"Givers Gain®","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-2","type":"rect","bbox":{"x":1,"y":2.7,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-2","type":"text","bbox":{"x":1.3,"y":2.7,"w":4.7,"h":0.9},"text":"Building Relationships","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-3","type":"rect","bbox":{"x":1,"y":3.9,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-3","type":"text","bbox":{"x":1.3,"y":3.9,"w":4.7,"h":0.9},"text":"Lifelong Learning","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-4","type":"rect","bbox":{"x":1,"y":5.1,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-4","type":"text","bbox":{"x":1.3,"y":5.1,"w":4.7,"h":0.9},"text":"Traditions + Innovation","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-5","type":"rect","bbox":{"x":7,"y":1.5,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-5","type":"text","bbox":{"x":7.3,"y":1.5,"w":4.7,"h":0.9},"text":"Positive Attitude","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-6","type":"rect","bbox":{"x":7,"y":2.7,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-6","type":"text","bbox":{"x":7.3,"y":2.7,"w":4.7,"h":0.9},"text":"Accountability","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"},{"id":"val-card-7","type":"rect","bbox":{"x":7,"y":3.9,"w":5.3,"h":0.9},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":1.5},"cornerRadius":0.15},{"id":"val-text-7","type":"text","bbox":{"x":7.3,"y":3.9,"w":4.7,"h":0.9},"text":"Recognition","font":{"family":"Calibri","size":22,"weight":700,"color":"#C8102E"},"align":"left","verticalAlign":"middle"}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Our Core Values","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Core Values","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":1,"y":1.5,"w":11.3,"h":4.8}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — core_values' OR m."name" ILIKE '%core_values%')
);

-- Template: speaker_rotation
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"speaker_rotation","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"pill-1","type":"rect","bbox":{"x":1.58,"y":1.5,"w":3.5,"h":0.6},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.3},{"id":"pill-2","type":"rect","bbox":{"x":8.25,"y":1.5,"w":3.5,"h":0.6},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.3},{"id":"pill-3","type":"rect","bbox":{"x":1.58,"y":4,"w":3.5,"h":0.6},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.3},{"id":"pill-4","type":"rect","bbox":{"x":8.25,"y":4,"w":3.5,"h":0.6},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.3}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Speaker Rotation","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.2,"w":10,"h":0.8}},{"id":"slot-body","kind":"body","name":"schedule","label":"Speaker Schedule","text":"Upcoming Speakers Schedule","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":0.33,"y":1.5,"w":12.67,"h":4.8}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — speaker_rotation' OR "name" ILIKE '%speaker_rotation%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — speaker_rotation',
  'Default layout for speaker_rotation',
  '{"version":1,"templateKey":"speaker_rotation","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"pill-1","type":"rect","bbox":{"x":1.58,"y":1.5,"w":3.5,"h":0.6},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.3},{"id":"pill-2","type":"rect","bbox":{"x":8.25,"y":1.5,"w":3.5,"h":0.6},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.3},{"id":"pill-3","type":"rect","bbox":{"x":1.58,"y":4,"w":3.5,"h":0.6},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.3},{"id":"pill-4","type":"rect","bbox":{"x":8.25,"y":4,"w":3.5,"h":0.6},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.3}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Speaker Rotation","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.2,"w":10,"h":0.8}},{"id":"slot-body","kind":"body","name":"schedule","label":"Speaker Schedule","text":"Upcoming Speakers Schedule","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":0.33,"y":1.5,"w":12.67,"h":4.8}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — speaker_rotation' OR m."name" ILIKE '%speaker_rotation%')
);

-- Template: image_slide
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"image_slide","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"content-card","type":"rect","bbox":{"x":1,"y":1.5,"w":11.333,"h":5},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Image Slide","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Content","text":"Slide Content","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":1,"y":1.5,"w":11.333,"h":5}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — image_slide' OR "name" ILIKE '%image_slide%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — image_slide',
  'Default layout for image_slide',
  '{"version":1,"templateKey":"image_slide","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"content-card","type":"rect","bbox":{"x":1,"y":1.5,"w":11.333,"h":5},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Image Slide","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Content","text":"Slide Content","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":1,"y":1.5,"w":11.333,"h":5}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — image_slide' OR m."name" ILIKE '%image_slide%')
);

-- Template: renewal_columns
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"renewal_columns","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"renewal-col-1","type":"rect","bbox":{"x":2,"y":1.5,"w":4.2,"h":4.8},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":2},"cornerRadius":0.15},{"id":"renewal-col-2","type":"rect","bbox":{"x":7.1,"y":1.5,"w":4.2,"h":4.8},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":2},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Upcoming Renewals","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"renewals","label":"Renewals List","text":"Upcoming Renewal Members","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":2,"y":1.5,"w":9.3,"h":4.8}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — renewal_columns' OR "name" ILIKE '%renewal_columns%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — renewal_columns',
  'Default layout for renewal_columns',
  '{"version":1,"templateKey":"renewal_columns","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"renewal-col-1","type":"rect","bbox":{"x":2,"y":1.5,"w":4.2,"h":4.8},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":2},"cornerRadius":0.15},{"id":"renewal-col-2","type":"rect","bbox":{"x":7.1,"y":1.5,"w":4.2,"h":4.8},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":2},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Upcoming Renewals","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"renewals","label":"Renewals List","text":"Upcoming Renewal Members","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":2,"y":1.5,"w":9.3,"h":4.8}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — renewal_columns' OR m."name" ILIKE '%renewal_columns%')
);

-- Template: investment_card
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"investment_card","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"inv-card-1","type":"rect","bbox":{"x":0.5,"y":1.5,"w":5.8,"h":4.8},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":2},"cornerRadius":0.2},{"id":"inv-card-1-pill","type":"rect","bbox":{"x":0.8,"y":1.75,"w":5.2,"h":0.75},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.15},{"id":"inv-card-2","type":"rect","bbox":{"x":7,"y":1.5,"w":5.8,"h":4.8},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#16A34A","width":2},"cornerRadius":0.2},{"id":"inv-card-2-pill","type":"rect","bbox":{"x":7.3,"y":1.75,"w":5.2,"h":0.75},"fill":{"type":"solid","color":"#16A34A"},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"TOTAL ANNUAL INVESTMENT","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"details","label":"Investment Details","text":"Membership Investment Details","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":0.5,"y":1.5,"w":12.3,"h":4.8}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — investment_card' OR "name" ILIKE '%investment_card%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — investment_card',
  'Default layout for investment_card',
  '{"version":1,"templateKey":"investment_card","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"inv-card-1","type":"rect","bbox":{"x":0.5,"y":1.5,"w":5.8,"h":4.8},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#C8102E","width":2},"cornerRadius":0.2},{"id":"inv-card-1-pill","type":"rect","bbox":{"x":0.8,"y":1.75,"w":5.2,"h":0.75},"fill":{"type":"solid","color":"#C8102E"},"cornerRadius":0.15},{"id":"inv-card-2","type":"rect","bbox":{"x":7,"y":1.5,"w":5.8,"h":4.8},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#16A34A","width":2},"cornerRadius":0.2},{"id":"inv-card-2-pill","type":"rect","bbox":{"x":7.3,"y":1.75,"w":5.2,"h":0.75},"fill":{"type":"solid","color":"#16A34A"},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"TOTAL ANNUAL INVESTMENT","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"details","label":"Investment Details","text":"Membership Investment Details","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":0.5,"y":1.5,"w":12.3,"h":4.8}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — investment_card' OR m."name" ILIKE '%investment_card%')
);

-- Template: weekly_presentation
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"weekly_presentation","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"bni-next-bar","type":"rect","bbox":{"x":0.5,"y":6.2,"w":12.333,"h":0.6},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.2,"w":12.333,"h":0.8}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Member Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.8,"y":1.5,"w":4.2,"h":4.4}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":5.4,"y":1.8,"w":7,"h":0.8}},{"id":"slot-category","kind":"body","name":"category","label":"Category","text":"Category / Classification","defaultFont":{"family":"Calibri","size":26,"weight":700,"color":"#222222"},"bbox":{"x":5.4,"y":2.7,"w":7,"h":0.7}},{"id":"slot-company","kind":"body","name":"company","label":"Company","text":"Company Name","defaultFont":{"family":"Calibri","size":22,"weight":400,"color":"#555555"},"bbox":{"x":5.4,"y":3.5,"w":7,"h":0.7}},{"id":"slot-next","kind":"body","name":"next_presenter","label":"Next Presenter","text":"Next Presenter: Upcoming Member","defaultFont":{"family":"Calibri","size":20,"weight":700,"color":"#FFFFFF"},"bbox":{"x":0.5,"y":6.2,"w":12.333,"h":0.6}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — weekly_presentation' OR "name" ILIKE '%weekly_presentation%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — weekly_presentation',
  'Default layout for weekly_presentation',
  '{"version":1,"templateKey":"weekly_presentation","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"bni-next-bar","type":"rect","bbox":{"x":0.5,"y":6.2,"w":12.333,"h":0.6},"fill":{"type":"solid","color":"#C8102E"}}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.2,"w":12.333,"h":0.8}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Member Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.8,"y":1.5,"w":4.2,"h":4.4}},{"id":"slot-names","kind":"names","name":"name","label":"Member Name","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":5.4,"y":1.8,"w":7,"h":0.8}},{"id":"slot-category","kind":"body","name":"category","label":"Category","text":"Category / Classification","defaultFont":{"family":"Calibri","size":26,"weight":700,"color":"#222222"},"bbox":{"x":5.4,"y":2.7,"w":7,"h":0.7}},{"id":"slot-company","kind":"body","name":"company","label":"Company","text":"Company Name","defaultFont":{"family":"Calibri","size":22,"weight":400,"color":"#555555"},"bbox":{"x":5.4,"y":3.5,"w":7,"h":0.7}},{"id":"slot-next","kind":"body","name":"next_presenter","label":"Next Presenter","text":"Next Presenter: Upcoming Member","defaultFont":{"family":"Calibri","size":20,"weight":700,"color":"#FFFFFF"},"bbox":{"x":0.5,"y":6.2,"w":12.333,"h":0.6}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — weekly_presentation' OR m."name" ILIKE '%weekly_presentation%')
);

-- Template: referrals_testimonials
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"referrals_testimonials","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"stat-card-1","type":"rect","bbox":{"x":9.3,"y":1.5,"w":3,"h":1.1},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15},{"id":"stat-card-2","type":"rect","bbox":{"x":9.3,"y":2.8,"w":3,"h":1.1},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15},{"id":"stat-card-3","type":"rect","bbox":{"x":9.3,"y":4.1,"w":3,"h":1.1},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Referrals & Testimonials","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.2,"w":10,"h":0.8}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Member Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.55,"y":1.5,"w":3.8,"h":4.5}},{"id":"slot-names","kind":"names","name":"name","label":"Member Details","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":5,"y":1.55,"w":4,"h":3.8}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — referrals_testimonials' OR "name" ILIKE '%referrals_testimonials%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — referrals_testimonials',
  'Default layout for referrals_testimonials',
  '{"version":1,"templateKey":"referrals_testimonials","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"stat-card-1","type":"rect","bbox":{"x":9.3,"y":1.5,"w":3,"h":1.1},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15},{"id":"stat-card-2","type":"rect","bbox":{"x":9.3,"y":2.8,"w":3,"h":1.1},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15},{"id":"stat-card-3","type":"rect","bbox":{"x":9.3,"y":4.1,"w":3,"h":1.1},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Referrals & Testimonials","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.2,"w":10,"h":0.8}},{"id":"slot-photo","kind":"photo_grid","name":"photo","label":"Member Photo","photoShape":"circle","photoCount":1,"bbox":{"x":0.55,"y":1.5,"w":3.8,"h":4.5}},{"id":"slot-names","kind":"names","name":"name","label":"Member Details","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":5,"y":1.55,"w":4,"h":3.8}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — referrals_testimonials' OR m."name" ILIKE '%referrals_testimonials%')
);

-- Template: external_pptx
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"external_pptx","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"content-card","type":"rect","bbox":{"x":1,"y":1.5,"w":11.333,"h":5},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"External Pptx","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Content","text":"Slide Content","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":1,"y":1.5,"w":11.333,"h":5}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — external_pptx' OR "name" ILIKE '%external_pptx%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — external_pptx',
  'Default layout for external_pptx',
  '{"version":1,"templateKey":"external_pptx","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"content-card","type":"rect","bbox":{"x":1,"y":1.5,"w":11.333,"h":5},"fill":{"type":"solid","color":"#F8FAFC"},"stroke":{"color":"#CBD5E1","width":1.5},"cornerRadius":0.15}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"External Pptx","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"left","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}},{"id":"slot-body","kind":"body","name":"body","label":"Content","text":"Slide Content","defaultFont":{"family":"Calibri","size":24,"weight":600,"color":"#222222"},"bbox":{"x":1,"y":1.5,"w":11.333,"h":5}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — external_pptx' OR m."name" ILIKE '%external_pptx%')
);

-- Template: video
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"video","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"video-frame","type":"media","bbox":{"x":2,"y":1.3,"w":9.333,"h":5.25},"assetId":"video.mp4","mediaType":"video","autoPlay":true}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Video Slide","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — video' OR "name" ILIKE '%video%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — video',
  'Default layout for video',
  '{"version":1,"templateKey":"video","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"video-frame","type":"media","bbox":{"x":2,"y":1.3,"w":9.333,"h":5.25},"assetId":"video.mp4","mediaType":"video","autoPlay":true}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Video Slide","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — video' OR m."name" ILIKE '%video%')
);

-- Template: sponsor_video_sequence
UPDATE "MasterLayout"
SET "document" = '{"version":1,"templateKey":"sponsor_video_sequence","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"video-frame","type":"media","bbox":{"x":2,"y":1.3,"w":9.333,"h":5.25},"assetId":"video.mp4","mediaType":"video","autoPlay":true}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Video Slide","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
    "updatedAt" = NOW()
WHERE ("name" = 'Default — sponsor_video_sequence' OR "name" ILIKE '%sponsor_video_sequence%')
  AND (
    "document" IS NULL
    OR "document"->'slots' IS NULL
    OR jsonb_array_length(COALESCE("document"->'slots', '[]'::jsonb)) = 0
  );

INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — sponsor_video_sequence',
  'Default layout for sponsor_video_sequence',
  '{"version":1,"templateKey":"sponsor_video_sequence","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[{"id":"video-frame","type":"media","bbox":{"x":2,"y":1.3,"w":9.333,"h":5.25},"assetId":"video.mp4","mediaType":"video","autoPlay":true}],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Video Slide","defaultFont":{"family":"Calibri","size":44,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — sponsor_video_sequence' OR m."name" ILIKE '%sponsor_video_sequence%')
);

-- Template: traffic_lights
INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — traffic_lights',
  'Default layout for traffic_lights',
  '{"version":1,"templateKey":"traffic_lights","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Traffic Lights","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — traffic_lights' OR m."name" ILIKE '%traffic_lights%')
);

-- Template: education_slot
INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — education_slot',
  'Default layout for education_slot',
  '{"version":1,"templateKey":"education_slot","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Education Slot","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — education_slot' OR m."name" ILIKE '%education_slot%')
);

-- Template: power_slot
INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — power_slot',
  'Default layout for power_slot',
  '{"version":1,"templateKey":"power_slot","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Power Slot","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — power_slot' OR m."name" ILIKE '%power_slot%')
);

-- Template: quote
INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — quote',
  'Default layout for quote',
  '{"version":1,"templateKey":"quote","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Positive Quote","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — quote' OR m."name" ILIKE '%quote%')
);

-- Template: blank
INSERT INTO "MasterLayout" ("id", "chapterId", "name", "description", "document", "schemaVersion", "isArchived", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."id",
  'Default — blank',
  'Default layout for blank',
  '{"version":1,"templateKey":"blank","size":{"w":13.333,"h":7.5,"unit":"in"},"background":{"type":"theme"},"elements":[],"slots":[{"id":"slot-title","kind":"title","name":"title","label":"Title","text":"Blank Slide","defaultFont":{"family":"Calibri","size":40,"weight":700,"color":"#C8102E"},"align":"center","bbox":{"x":0.5,"y":0.15,"w":12.333,"h":0.9}}]}'::jsonb,
  1,
  false,
  NOW(),
  NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
  SELECT 1 FROM "MasterLayout" m
  WHERE m."chapterId" = c."id"
    AND (m."name" = 'Default — blank' OR m."name" ILIKE '%blank%')
);

-- Ensure every chapter has an active master layout and snapshot
UPDATE "Chapter" c
SET "activeMasterLayoutId" = (
  SELECT m."id" FROM "MasterLayout" m
  WHERE m."chapterId" = c."id" AND m."isArchived" = false
  ORDER BY (CASE WHEN m."name" = 'Default — welcome' THEN 0 WHEN m."name" ILIKE '%welcome%' AND m."name" NOT ILIKE '%visitor%' THEN 1 ELSE 2 END), m."createdAt" ASC
  LIMIT 1
)
WHERE c."activeMasterLayoutId" IS NULL
  AND EXISTS (SELECT 1 FROM "MasterLayout" m WHERE m."chapterId" = c."id");

UPDATE "Chapter" c
SET "activeLayoutSnapshot" = m."document",
    "activeLayoutAppliedAt" = NOW()
FROM "MasterLayout" m
WHERE c."activeMasterLayoutId" = m."id"
  AND (c."activeLayoutSnapshot" IS NULL OR jsonb_array_length(COALESCE(c."activeLayoutSnapshot"->'slots', '[]'::jsonb)) = 0);
