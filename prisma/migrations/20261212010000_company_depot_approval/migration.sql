-- AlterTable
ALTER TABLE "CompanyDepotCommission" ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT,
ADD COLUMN     "reviewedByName" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'APPROVED';

-- AlterTable
ALTER TABLE "CompanyDepotExpense" ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT,
ADD COLUMN     "reviewedByName" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'APPROVED';

-- CreateIndex
CREATE INDEX "CompanyDepotCommission_businessId_status_date_idx" ON "CompanyDepotCommission"("businessId", "status", "date");

-- CreateIndex
CREATE INDEX "CompanyDepotExpense_businessId_status_date_idx" ON "CompanyDepotExpense"("businessId", "status", "date");

