-- CreateTable
CREATE TABLE "ModuleSubFeature" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModuleSubFeature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ModuleSubFeature_moduleId_idx" ON "ModuleSubFeature"("moduleId");

-- AddForeignKey
ALTER TABLE "ModuleSubFeature" ADD CONSTRAINT "ModuleSubFeature_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "Module"("id") ON DELETE CASCADE ON UPDATE CASCADE;
