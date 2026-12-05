-- CreateEnum
CREATE TYPE "PosPayMethod" AS ENUM ('CASH', 'BANK', 'MOBILE', 'DUE', 'EXCHANGE');

-- CreateEnum
CREATE TYPE "PosShiftStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "PosReturnKind" AS ENUM ('RETURN', 'EXCHANGE');

-- CreateEnum
CREATE TYPE "PosProductKind" AS ENUM ('PURCHASED', 'PRODUCED', 'RAW');

-- CreateEnum
CREATE TYPE "PosMoveType" AS ENUM ('PURCHASE', 'SALE', 'RETURN', 'ADJUST', 'PRODUCTION_IN', 'PRODUCTION_OUT');

-- CreateEnum
CREATE TYPE "PosCashType" AS ENUM ('SALE_CASH', 'REFUND_CASH', 'PURCHASE_PAYMENT', 'SUPPLIER_PAYMENT', 'EXPENSE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUST');

-- CreateTable
CREATE TABLE "PosProduct" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "barcode" TEXT,
    "category" TEXT,
    "kind" "PosProductKind" NOT NULL DEFAULT 'PURCHASED',
    "unit" TEXT NOT NULL DEFAULT 'পিস',
    "packSize" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "costPrice" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "salePrice" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "wholesalePrice" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "minStock" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "stock" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "trackBatch" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PosProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosSupplier" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "openingDue" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosSupplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosPurchase" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "purchaseNo" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "supplierId" TEXT,
    "invoiceNo" TEXT,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "paid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "due" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosPurchaseItem" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "lineTotal" DECIMAL(14,2) NOT NULL,
    "batchNo" TEXT,
    "expiryDate" TIMESTAMP(3),

    CONSTRAINT "PosPurchaseItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosRecipe" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "yieldQty" DECIMAL(14,3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PosRecipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosRecipeLine" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "PosRecipeLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosProduction" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "productionNo" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "materialCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "otherCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalCost" DECIMAL(14,2) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "batchNo" TEXT,
    "expiryDate" TIMESTAMP(3),
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosProduction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosProductionInput" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "lineCost" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "PosProductionInput_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosShift" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "shiftNo" TEXT NOT NULL,
    "openedById" TEXT NOT NULL,
    "openedByName" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openingCash" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "PosShiftStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "countedCash" DECIMAL(14,2),
    "expectedCash" DECIMAL(14,2),
    "note" TEXT,

    CONSTRAINT "PosShift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosSale" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "billNo" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "soldById" TEXT NOT NULL,
    "soldByName" TEXT NOT NULL,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "priceMode" TEXT NOT NULL DEFAULT 'retail',
    "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vatPercent" DECIMAL(6,3) NOT NULL DEFAULT 0,
    "vatAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paidTotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "dueAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cashTendered" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "changeReturned" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosSaleItem" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "barcode" TEXT,
    "unitName" TEXT,
    "batchId" TEXT,
    "batchNo" TEXT,
    "expiryDate" TIMESTAMP(3),
    "quantity" DECIMAL(14,3) NOT NULL,
    "packSize" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(14,2) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(14,2) NOT NULL,
    "returnedQty" DECIMAL(14,3) NOT NULL DEFAULT 0,

    CONSTRAINT "PosSaleItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosPayment" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "method" "PosPayMethod" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reference" TEXT,

    CONSTRAINT "PosPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosReturn" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "returnNo" TEXT NOT NULL,
    "kind" "PosReturnKind" NOT NULL DEFAULT 'RETURN',
    "saleId" TEXT,
    "saleBillNo" TEXT,
    "shiftId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "refundMethod" "PosPayMethod" NOT NULL,
    "totalAmount" DECIMAL(14,2) NOT NULL,
    "creditUsed" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosReturnItem" (
    "id" TEXT NOT NULL,
    "returnId" TEXT NOT NULL,
    "saleItemId" TEXT,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "batchId" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitPrice" DECIMAL(14,2) NOT NULL,
    "lineTotal" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "PosReturnItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosBatch" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "batchNo" TEXT NOT NULL,
    "expiryDate" TIMESTAMP(3),
    "quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "costPrice" DECIMAL(14,4),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosStockMovement" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "batchId" TEXT,
    "type" "PosMoveType" NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosStockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosCashEntry" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "type" "PosCashType" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "head" TEXT,
    "narration" TEXT,
    "refType" TEXT,
    "refId" TEXT,
    "voucherId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosCashEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PosProduct_businessId_name_idx" ON "PosProduct"("businessId", "name");

-- CreateIndex
CREATE INDEX "PosProduct_businessId_kind_idx" ON "PosProduct"("businessId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "PosProduct_businessId_barcode_key" ON "PosProduct"("businessId", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "PosProduct_businessId_code_key" ON "PosProduct"("businessId", "code");

-- CreateIndex
CREATE INDEX "PosSupplier_businessId_name_idx" ON "PosSupplier"("businessId", "name");

-- CreateIndex
CREATE INDEX "PosPurchase_businessId_date_idx" ON "PosPurchase"("businessId", "date");

-- CreateIndex
CREATE INDEX "PosPurchase_supplierId_idx" ON "PosPurchase"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "PosPurchase_businessId_purchaseNo_key" ON "PosPurchase"("businessId", "purchaseNo");

-- CreateIndex
CREATE INDEX "PosPurchaseItem_purchaseId_idx" ON "PosPurchaseItem"("purchaseId");

-- CreateIndex
CREATE INDEX "PosPurchaseItem_productId_idx" ON "PosPurchaseItem"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "PosRecipe_businessId_productId_key" ON "PosRecipe"("businessId", "productId");

-- CreateIndex
CREATE INDEX "PosRecipeLine_recipeId_idx" ON "PosRecipeLine"("recipeId");

-- CreateIndex
CREATE INDEX "PosProduction_businessId_date_idx" ON "PosProduction"("businessId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "PosProduction_businessId_productionNo_key" ON "PosProduction"("businessId", "productionNo");

-- CreateIndex
CREATE INDEX "PosProductionInput_productionId_idx" ON "PosProductionInput"("productionId");

-- CreateIndex
CREATE INDEX "PosShift_businessId_status_idx" ON "PosShift"("businessId", "status");

-- CreateIndex
CREATE INDEX "PosShift_businessId_openedAt_idx" ON "PosShift"("businessId", "openedAt");

-- CreateIndex
CREATE INDEX "PosShift_businessId_openedById_status_idx" ON "PosShift"("businessId", "openedById", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PosShift_businessId_shiftNo_key" ON "PosShift"("businessId", "shiftNo");

-- CreateIndex
CREATE INDEX "PosSale_businessId_createdAt_idx" ON "PosSale"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "PosSale_shiftId_idx" ON "PosSale"("shiftId");

-- CreateIndex
CREATE UNIQUE INDEX "PosSale_businessId_billNo_key" ON "PosSale"("businessId", "billNo");

-- CreateIndex
CREATE INDEX "PosSaleItem_saleId_idx" ON "PosSaleItem"("saleId");

-- CreateIndex
CREATE INDEX "PosSaleItem_productId_idx" ON "PosSaleItem"("productId");

-- CreateIndex
CREATE INDEX "PosPayment_saleId_idx" ON "PosPayment"("saleId");

-- CreateIndex
CREATE INDEX "PosReturn_businessId_createdAt_idx" ON "PosReturn"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "PosReturn_shiftId_idx" ON "PosReturn"("shiftId");

-- CreateIndex
CREATE INDEX "PosReturn_saleId_idx" ON "PosReturn"("saleId");

-- CreateIndex
CREATE UNIQUE INDEX "PosReturn_businessId_returnNo_key" ON "PosReturn"("businessId", "returnNo");

-- CreateIndex
CREATE INDEX "PosReturnItem_returnId_idx" ON "PosReturnItem"("returnId");

-- CreateIndex
CREATE INDEX "PosBatch_businessId_expiryDate_idx" ON "PosBatch"("businessId", "expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "PosBatch_businessId_productId_batchNo_key" ON "PosBatch"("businessId", "productId", "batchNo");

-- CreateIndex
CREATE INDEX "PosStockMovement_businessId_createdAt_idx" ON "PosStockMovement"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "PosStockMovement_businessId_productId_idx" ON "PosStockMovement"("businessId", "productId");

-- CreateIndex
CREATE INDEX "PosCashEntry_businessId_createdAt_idx" ON "PosCashEntry"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "PosCashEntry_businessId_type_idx" ON "PosCashEntry"("businessId", "type");

-- AddForeignKey
ALTER TABLE "PosProduct" ADD CONSTRAINT "PosProduct_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosSupplier" ADD CONSTRAINT "PosSupplier_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosPurchase" ADD CONSTRAINT "PosPurchase_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosPurchase" ADD CONSTRAINT "PosPurchase_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "PosSupplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosPurchaseItem" ADD CONSTRAINT "PosPurchaseItem_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "PosPurchase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosRecipe" ADD CONSTRAINT "PosRecipe_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosRecipeLine" ADD CONSTRAINT "PosRecipeLine_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "PosRecipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosProduction" ADD CONSTRAINT "PosProduction_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosProductionInput" ADD CONSTRAINT "PosProductionInput_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "PosProduction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosShift" ADD CONSTRAINT "PosShift_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosSale" ADD CONSTRAINT "PosSale_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosSale" ADD CONSTRAINT "PosSale_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "PosShift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosSaleItem" ADD CONSTRAINT "PosSaleItem_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "PosSale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosPayment" ADD CONSTRAINT "PosPayment_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "PosSale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosReturn" ADD CONSTRAINT "PosReturn_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosReturn" ADD CONSTRAINT "PosReturn_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "PosSale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosReturn" ADD CONSTRAINT "PosReturn_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "PosShift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosReturnItem" ADD CONSTRAINT "PosReturnItem_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "PosReturn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosBatch" ADD CONSTRAINT "PosBatch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosStockMovement" ADD CONSTRAINT "PosStockMovement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosCashEntry" ADD CONSTRAINT "PosCashEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

