-- CreateTable
CREATE TABLE "PeriodClosing" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "cutoffDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "digest" TEXT NOT NULL,
    "excelAt" TIMESTAMP(3),
    "excelName" TEXT,
    "printAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "summary" TEXT,

    CONSTRAINT "PeriodClosing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PeriodClosing_businessId_cutoffDate_idx" ON "PeriodClosing"("businessId", "cutoffDate");

-- CreateIndex
CREATE INDEX "PeriodClosing_businessId_status_idx" ON "PeriodClosing"("businessId", "status");

-- AddForeignKey
ALTER TABLE "PeriodClosing" ADD CONSTRAINT "PeriodClosing_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
