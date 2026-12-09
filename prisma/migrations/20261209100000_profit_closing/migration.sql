-- CreateTable
CREATE TABLE "BusinessPartner" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sharePercent" DECIMAL(7,3) NOT NULL,
    "accountId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProfitClosing" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "closingNo" TEXT NOT NULL,
    "fromDate" TIMESTAMP(3) NOT NULL,
    "toDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CLOSED',
    "totalIncome" DECIMAL(14,2) NOT NULL,
    "totalExpense" DECIMAL(14,2) NOT NULL,
    "netProfit" DECIMAL(14,2) NOT NULL,
    "totalSales" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalPurchase" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "openingStock" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "closingStock" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "previousLockDate" TIMESTAMP(3),
    "note" TEXT,
    "closedById" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reopenedById" TEXT,
    "reopenedAt" TIMESTAMP(3),
    "reopenNote" TEXT,

    CONSTRAINT "ProfitClosing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProfitShare" (
    "id" TEXT NOT NULL,
    "closingId" TEXT NOT NULL,
    "partnerId" TEXT,
    "partnerName" TEXT NOT NULL,
    "sharePercent" DECIMAL(7,3) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "mode" TEXT NOT NULL,
    "payAccountId" TEXT,
    "voucherId" TEXT,

    CONSTRAINT "ProfitShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BusinessPartner_businessId_isActive_idx" ON "BusinessPartner"("businessId", "isActive");

-- CreateIndex
CREATE INDEX "ProfitClosing_businessId_toDate_idx" ON "ProfitClosing"("businessId", "toDate");

-- CreateIndex
CREATE UNIQUE INDEX "ProfitClosing_businessId_closingNo_key" ON "ProfitClosing"("businessId", "closingNo");

-- CreateIndex
CREATE INDEX "ProfitShare_closingId_idx" ON "ProfitShare"("closingId");

-- AddForeignKey
ALTER TABLE "BusinessPartner" ADD CONSTRAINT "BusinessPartner_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfitClosing" ADD CONSTRAINT "ProfitClosing_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfitShare" ADD CONSTRAINT "ProfitShare_closingId_fkey" FOREIGN KEY ("closingId") REFERENCES "ProfitClosing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
