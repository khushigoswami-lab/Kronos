-- Additive and nullable: old clients and existing rows retain their behavior.
ALTER TABLE "Member" ADD COLUMN "bniTotalMonths" INTEGER;
