-- Clean up test chapters created during signup testing
-- Free up associated admin email addresses in "User" table

DO $$
DECLARE
    test_slugs TEXT[] := ARRAY[
        'bni-kronos-mty38sow',
        'bni-kronos-mty0chnj',
        'temp',
        'bni',
        'bni-kronos',
        'test'
    ];
    ch RECORD;
BEGIN
    FOR ch IN SELECT id, slug, name FROM "Chapter" WHERE slug = ANY(test_slugs) LOOP
        -- 1. Remove pending checkouts
        DELETE FROM "PendingCheckout" WHERE "chapterId" = ch.id;
        
        -- 2. Clear self-referencing layout FK
        UPDATE "Chapter" SET "activeMasterLayoutId" = NULL, "activeLayoutSnapshot" = NULL WHERE "id" = ch.id;
        
        -- 3. Delete non-cascading children
        DELETE FROM "ProfileSnapshot" WHERE "chapterId" = ch.id;
        DELETE FROM "SeatingArrangement" WHERE "chapterId" = ch.id;
        
        -- 4. Delete associated notifications and users (frees up emails)
        DELETE FROM "Notification" WHERE "userId" IN (SELECT id FROM "User" WHERE "chapterId" = ch.id);
        DELETE FROM "User" WHERE "chapterId" = ch.id;
        
        -- 5. Delete chapter (cascades to members, subscriptions, etc.)
        DELETE FROM "Chapter" WHERE "id" = ch.id;
    END LOOP;
END $$;
