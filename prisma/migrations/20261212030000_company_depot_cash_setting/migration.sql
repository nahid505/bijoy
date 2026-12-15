-- AlterTable
ALTER TABLE "CompanyDepotCommission" ADD COLUMN     "cashAccountId" TEXT;

-- AlterTable
ALTER TABLE "CompanyDepotExpense" ADD COLUMN     "cashAccountId" TEXT;

-- CreateTable
CREATE TABLE "CompanyDepotSetting" (
    "businessId" TEXT NOT NULL,
    "cashAccountId" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyDepotSetting_pkey" PRIMARY KEY ("businessId")
);

-- AddForeignKey
ALTER TABLE "CompanyDepotSetting" ADD CONSTRAINT "CompanyDepotSetting_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

