-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN "whatsappPhoneNumberId" TEXT,
ADD COLUMN "whatsappTokenCiphertext" TEXT,
ADD COLUMN "whatsappTokenIv" TEXT;

-- DOWN (manual rollback)
-- ALTER TABLE "Chapter" DROP COLUMN "whatsappPhoneNumberId", DROP COLUMN "whatsappTokenCiphertext", DROP COLUMN "whatsappTokenIv";
