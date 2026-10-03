-- CreateEnum
CREATE TYPE "RoleSlideLinkBatchOperation" AS ENUM ('APPLY', 'UNDO');

-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN     "roleDefaultVersionId" TEXT;

-- AlterTable
ALTER TABLE "RoleDefinition" ADD COLUMN     "defaultTemplateSlug" TEXT,
ADD COLUMN     "mappingRevision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PlatformSettings" ADD COLUMN     "activeRoleDefaultVersionId" TEXT;

-- CreateTable
CREATE TABLE "RoleDefaultVersion" (
    "id" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "sourceReference" TEXT,
    "sourceManifestHash" TEXT NOT NULL,
    "manifestHash" TEXT NOT NULL,

    CONSTRAINT "RoleDefaultVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleDefaultTemplate" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL,
    "isEnabled" BOOLEAN NOT NULL,
    "allowMultiple" BOOLEAN NOT NULL,
    "frequency" "RoleFrequency" NOT NULL,
    "displayMode" "SlideDisplayMode" NOT NULL,
    "maxPerSlide" INTEGER NOT NULL,
    "maxSlidePages" INTEGER,

    CONSTRAINT "RoleDefaultTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleDefaultTemplateSlideMapping" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "slideKey" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL,
    "displayMode" "SlideDisplayMode" NOT NULL,
    "templateKey" TEXT NOT NULL,

    CONSTRAINT "RoleDefaultTemplateSlideMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleDefaultSlideBlueprint" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "slideKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "SlideType" NOT NULL,
    "displayOrder" INTEGER NOT NULL,
    "config" JSONB NOT NULL,

    CONSTRAINT "RoleDefaultSlideBlueprint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleSlideLinkBatch" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "operation" "RoleSlideLinkBatchOperation" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "canonicalRequestHash" TEXT NOT NULL,
    "previewIdentity" TEXT,
    "pinnedDefaultVersionId" TEXT,
    "beforeMappings" JSONB NOT NULL,
    "afterMappings" JSONB NOT NULL,
    "beforeRevisions" JSONB NOT NULL,
    "afterRevisions" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "parentApplyReceiptId" TEXT,
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleSlideLinkBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RoleDefaultVersion_versionNumber_key" ON "RoleDefaultVersion"("versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "RoleDefaultTemplate_versionId_slug_key" ON "RoleDefaultTemplate"("versionId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "RoleDefaultTemplate_id_versionId_key" ON "RoleDefaultTemplate"("id", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "RoleDefaultTemplateSlideMapping_versionId_slideKey_key" ON "RoleDefaultTemplateSlideMapping"("versionId", "slideKey");

-- CreateIndex
CREATE UNIQUE INDEX "RoleDefaultSlideBlueprint_versionId_slideKey_key" ON "RoleDefaultSlideBlueprint"("versionId", "slideKey");

-- CreateIndex
CREATE INDEX "RoleSlideLinkBatch_chapterId_createdAt_idx" ON "RoleSlideLinkBatch"("chapterId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RoleSlideLinkBatch_chapterId_operation_idempotencyKey_key" ON "RoleSlideLinkBatch"("chapterId", "operation", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "RoleSlideLinkBatch_id_chapterId_key" ON "RoleSlideLinkBatch"("id", "chapterId");

-- AddForeignKey
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_roleDefaultVersionId_fkey" FOREIGN KEY ("roleDefaultVersionId") REFERENCES "RoleDefaultVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformSettings" ADD CONSTRAINT "PlatformSettings_activeRoleDefaultVersionId_fkey" FOREIGN KEY ("activeRoleDefaultVersionId") REFERENCES "RoleDefaultVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleDefaultTemplate" ADD CONSTRAINT "RoleDefaultTemplate_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "RoleDefaultVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleDefaultTemplateSlideMapping" ADD CONSTRAINT "RoleDefaultTemplateSlideMapping_templateId_versionId_fkey" FOREIGN KEY ("templateId", "versionId") REFERENCES "RoleDefaultTemplate"("id", "versionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleDefaultSlideBlueprint" ADD CONSTRAINT "RoleDefaultSlideBlueprint_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "RoleDefaultVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleSlideLinkBatch" ADD CONSTRAINT "RoleSlideLinkBatch_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleSlideLinkBatch" ADD CONSTRAINT "RoleSlideLinkBatch_pinnedDefaultVersionId_fkey" FOREIGN KEY ("pinnedDefaultVersionId") REFERENCES "RoleDefaultVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleSlideLinkBatch" ADD CONSTRAINT "RoleSlideLinkBatch_parentApplyReceiptId_chapterId_fkey" FOREIGN KEY ("parentApplyReceiptId", "chapterId") REFERENCES "RoleSlideLinkBatch"("id", "chapterId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- No existing row is rewritten. Snapshot composition is insert-only within
-- publication transactions, so immutable history never needs a mutation.
CREATE FUNCTION bni_reject_role_default_snapshot_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Role default snapshots are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER role_default_version_immutable
BEFORE UPDATE OR DELETE ON "RoleDefaultVersion"
FOR EACH ROW EXECUTE FUNCTION bni_reject_role_default_snapshot_mutation();
CREATE TRIGGER role_default_template_immutable
BEFORE UPDATE OR DELETE ON "RoleDefaultTemplate"
FOR EACH ROW EXECUTE FUNCTION bni_reject_role_default_snapshot_mutation();
CREATE TRIGGER role_default_mapping_immutable
BEFORE UPDATE OR DELETE ON "RoleDefaultTemplateSlideMapping"
FOR EACH ROW EXECUTE FUNCTION bni_reject_role_default_snapshot_mutation();
CREATE TRIGGER role_default_blueprint_immutable
BEFORE UPDATE OR DELETE ON "RoleDefaultSlideBlueprint"
FOR EACH ROW EXECUTE FUNCTION bni_reject_role_default_snapshot_mutation();

-- Component insertion is permitted only during the transaction that inserts
-- its version. After commit, even an append would invalidate manifestHash.
CREATE FUNCTION bni_guard_role_default_component_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent_xid bigint;
BEGIN
  SELECT xmin::text::bigint INTO parent_xid
    FROM "RoleDefaultVersion" WHERE id = NEW."versionId";
  IF parent_xid IS DISTINCT FROM (txid_current() % 4294967296) THEN
    RAISE EXCEPTION 'Role default snapshot composition is sealed after creation'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER role_default_template_insert_sealed
BEFORE INSERT ON "RoleDefaultTemplate"
FOR EACH ROW EXECUTE FUNCTION bni_guard_role_default_component_insert();
CREATE TRIGGER role_default_mapping_insert_sealed
BEFORE INSERT ON "RoleDefaultTemplateSlideMapping"
FOR EACH ROW EXECUTE FUNCTION bni_guard_role_default_component_insert();
CREATE TRIGGER role_default_blueprint_insert_sealed
BEFORE INSERT ON "RoleDefaultSlideBlueprint"
FOR EACH ROW EXECUTE FUNCTION bni_guard_role_default_component_insert();

ALTER TABLE "RoleSlideLinkBatch" ADD CONSTRAINT "RoleSlideLinkBatch_parent_operation_check"
CHECK ((operation = 'APPLY' AND "parentApplyReceiptId" IS NULL)
    OR (operation = 'UNDO' AND "parentApplyReceiptId" IS NOT NULL));

CREATE FUNCTION bni_protect_role_slide_batch_receipt()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Role slide batch receipts cannot be deleted' USING ERRCODE = '23514';
  END IF;
  IF (to_jsonb(NEW) - 'undoneAt') IS DISTINCT FROM (to_jsonb(OLD) - 'undoneAt')
     OR (NEW."undoneAt" IS DISTINCT FROM OLD."undoneAt"
         AND (OLD.operation <> 'APPLY' OR OLD."undoneAt" IS NOT NULL OR NEW."undoneAt" IS NULL)) THEN
    RAISE EXCEPTION 'Role slide batch receipts are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER role_slide_batch_receipt_immutable
BEFORE UPDATE OR DELETE ON "RoleSlideLinkBatch"
FOR EACH ROW EXECUTE FUNCTION bni_protect_role_slide_batch_receipt();
