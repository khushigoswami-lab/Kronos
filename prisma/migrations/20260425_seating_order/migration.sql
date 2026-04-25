-- CreateEnum
CREATE TYPE "SeatingOrderStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "SeatAssignmentType" AS ENUM ('PERSON_LOCKED', 'ROLE_LOCKED', 'FREE', 'EMPTY');

-- CreateTable
CREATE TABLE "SeatingOrder" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "status" "SeatingOrderStatus" NOT NULL,
    "monthLabel" TEXT,
    "publishedAt" TIMESTAMP(3),
    "publishedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeatingOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatingAssignment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "seatNumber" INTEGER NOT NULL,
    "assignmentType" "SeatAssignmentType" NOT NULL,
    "memberId" TEXT,
    "roleDefinitionId" TEXT,
    "isVisitorAnchor" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "SeatingAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatingAvoidancePair" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "memberAId" TEXT NOT NULL,
    "memberBId" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeatingAvoidancePair_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatingLayoutDefaults" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "ltSeats" INTEGER NOT NULL DEFAULT 3,
    "innerPerSide" INTEGER NOT NULL DEFAULT 26,
    "middlePerSide" INTEGER NOT NULL DEFAULT 0,
    "outerPerSide" INTEGER NOT NULL DEFAULT 27,
    "showrunnerMemberId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeatingLayoutDefaults_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SeatingOrder_chapterId_status_publishedAt_idx" ON "SeatingOrder"("chapterId", "status", "publishedAt");

-- CreateIndex
CREATE INDEX "SeatingAssignment_orderId_seatNumber_idx" ON "SeatingAssignment"("orderId", "seatNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SeatingAssignment_orderId_seatNumber_key" ON "SeatingAssignment"("orderId", "seatNumber");

-- CreateIndex
CREATE INDEX "SeatingAvoidancePair_chapterId_idx" ON "SeatingAvoidancePair"("chapterId");

-- CreateIndex
CREATE UNIQUE INDEX "SeatingAvoidancePair_chapterId_memberAId_memberBId_key" ON "SeatingAvoidancePair"("chapterId", "memberAId", "memberBId");

-- CreateIndex
CREATE UNIQUE INDEX "SeatingLayoutDefaults_chapterId_key" ON "SeatingLayoutDefaults"("chapterId");

-- AddForeignKey
ALTER TABLE "SeatingOrder" ADD CONSTRAINT "SeatingOrder_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatingAssignment" ADD CONSTRAINT "SeatingAssignment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SeatingOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatingAssignment" ADD CONSTRAINT "SeatingAssignment_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatingAssignment" ADD CONSTRAINT "SeatingAssignment_roleDefinitionId_fkey" FOREIGN KEY ("roleDefinitionId") REFERENCES "RoleDefinition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatingAvoidancePair" ADD CONSTRAINT "SeatingAvoidancePair_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatingAvoidancePair" ADD CONSTRAINT "SeatingAvoidancePair_memberAId_fkey" FOREIGN KEY ("memberAId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatingAvoidancePair" ADD CONSTRAINT "SeatingAvoidancePair_memberBId_fkey" FOREIGN KEY ("memberBId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatingLayoutDefaults" ADD CONSTRAINT "SeatingLayoutDefaults_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatingLayoutDefaults" ADD CONSTRAINT "SeatingLayoutDefaults_showrunnerMemberId_fkey" FOREIGN KEY ("showrunnerMemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
