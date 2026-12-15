-- CreateTable
CREATE TABLE "CompanyDepotCommission" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "reference" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyDepotCommission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyDepotExpense" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyDepotExpense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanyDepotCommission_businessId_date_idx" ON "CompanyDepotCommission"("businessId", "date");

-- CreateIndex
CREATE INDEX "CompanyDepotExpense_businessId_date_idx" ON "CompanyDepotExpense"("businessId", "date");

-- CreateIndex
CREATE INDEX "CompanyDepotExpense_businessId_category_idx" ON "CompanyDepotExpense"("businessId", "category");

-- AddForeignKey
ALTER TABLE "CompanyDepotCommission" ADD CONSTRAINT "CompanyDepotCommission_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyDepotExpense" ADD CONSTRAINT "CompanyDepotExpense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

