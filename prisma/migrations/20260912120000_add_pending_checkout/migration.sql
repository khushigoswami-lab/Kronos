-- CreateTable
CREATE TABLE "PendingCheckout" (
    "referenceId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "payload" JSONB NOT NULL,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "paymentsSessionId" TEXT,
    "paymentId" TEXT,
    "signature" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PendingCheckout_pkey" PRIMARY KEY ("referenceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PendingCheckout_paymentsSessionId_key" ON "PendingCheckout"("paymentsSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "PendingCheckout_paymentId_key" ON "PendingCheckout"("paymentId");

-- CreateIndex
CREATE INDEX "PendingCheckout_status_idx" ON "PendingCheckout"("status");

-- CreateIndex
CREATE INDEX "PendingCheckout_customerEmail_idx" ON "PendingCheckout"("customerEmail");

-- CreateIndex
CREATE INDEX "PendingCheckout_chapterId_idx" ON "PendingCheckout"("chapterId");
