-- R12-architecture: cache the last-generated deck's slide-key order on the
-- chapter row. /slide-manager numbering reads this instead of running its
-- own (Node-side) duplicate of the Python renderer. Drift becomes
-- impossible — UI always shows the positions of the deck Python last shipped.
--
-- Shape: { "slideKeys": string[], "slidesCount": number, "generatedAt": ISO }
-- Null until the first /generate-full completes; UI shows "—" for slides
-- whose key isn't present (new / unsaved / disabled).
ALTER TABLE "Chapter" ADD COLUMN "lastDeckNumbering" JSONB;
