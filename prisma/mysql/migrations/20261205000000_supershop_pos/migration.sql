-- CreateTable
CREATE TABLE `PosProduct` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NULL,
    `barcode` VARCHAR(191) NULL,
    `category` TEXT NULL,
    `kind` ENUM('PURCHASED', 'PRODUCED', 'RAW') NOT NULL DEFAULT 'PURCHASED',
    `unit` VARCHAR(191) NOT NULL DEFAULT 'পিস',
    `packSize` DECIMAL(14, 3) NOT NULL DEFAULT 1,
    `costPrice` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `salePrice` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `wholesalePrice` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `minStock` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `stock` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `trackBatch` BOOLEAN NOT NULL DEFAULT false,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `PosProduct_businessId_name_idx`(`businessId`, `name`),
    INDEX `PosProduct_businessId_kind_idx`(`businessId`, `kind`),
    UNIQUE INDEX `PosProduct_businessId_barcode_key`(`businessId`, `barcode`),
    UNIQUE INDEX `PosProduct_businessId_code_key`(`businessId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosSupplier` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `phone` TEXT NULL,
    `address` TEXT NULL,
    `openingDue` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PosSupplier_businessId_name_idx`(`businessId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosPurchase` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `purchaseNo` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `supplierId` VARCHAR(191) NULL,
    `invoiceNo` TEXT NULL,
    `subtotal` DECIMAL(14, 2) NOT NULL,
    `discount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(14, 2) NOT NULL,
    `paid` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `due` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `note` TEXT NULL,
    `createdById` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PosPurchase_businessId_date_idx`(`businessId`, `date`),
    INDEX `PosPurchase_supplierId_idx`(`supplierId`),
    UNIQUE INDEX `PosPurchase_businessId_purchaseNo_key`(`businessId`, `purchaseNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosPurchaseItem` (
    `id` VARCHAR(191) NOT NULL,
    `purchaseId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `productName` TEXT NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `unitCost` DECIMAL(14, 4) NOT NULL,
    `lineTotal` DECIMAL(14, 2) NOT NULL,
    `batchNo` TEXT NULL,
    `expiryDate` DATETIME(3) NULL,

    INDEX `PosPurchaseItem_purchaseId_idx`(`purchaseId`),
    INDEX `PosPurchaseItem_productId_idx`(`productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosRecipe` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `yieldQty` DECIMAL(14, 3) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PosRecipe_businessId_productId_key`(`businessId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosRecipeLine` (
    `id` VARCHAR(191) NOT NULL,
    `recipeId` VARCHAR(191) NOT NULL,
    `productId` TEXT NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,

    INDEX `PosRecipeLine_recipeId_idx`(`recipeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosProduction` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `productionNo` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `productId` TEXT NOT NULL,
    `productName` TEXT NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `materialCost` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `otherCost` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `totalCost` DECIMAL(14, 2) NOT NULL,
    `unitCost` DECIMAL(14, 4) NOT NULL,
    `batchNo` TEXT NULL,
    `expiryDate` DATETIME(3) NULL,
    `note` TEXT NULL,
    `createdById` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PosProduction_businessId_date_idx`(`businessId`, `date`),
    UNIQUE INDEX `PosProduction_businessId_productionNo_key`(`businessId`, `productionNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosProductionInput` (
    `id` VARCHAR(191) NOT NULL,
    `productionId` VARCHAR(191) NOT NULL,
    `productId` TEXT NOT NULL,
    `productName` TEXT NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `unitCost` DECIMAL(14, 4) NOT NULL,
    `lineCost` DECIMAL(14, 2) NOT NULL,

    INDEX `PosProductionInput_productionId_idx`(`productionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosShift` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `shiftNo` VARCHAR(191) NOT NULL,
    `openedById` VARCHAR(191) NOT NULL,
    `openedByName` TEXT NOT NULL,
    `openedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `openingCash` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `closedAt` DATETIME(3) NULL,
    `closedById` TEXT NULL,
    `countedCash` DECIMAL(14, 2) NULL,
    `expectedCash` DECIMAL(14, 2) NULL,
    `note` TEXT NULL,

    INDEX `PosShift_businessId_status_idx`(`businessId`, `status`),
    INDEX `PosShift_businessId_openedAt_idx`(`businessId`, `openedAt`),
    INDEX `PosShift_businessId_openedById_status_idx`(`businessId`, `openedById`, `status`),
    UNIQUE INDEX `PosShift_businessId_shiftNo_key`(`businessId`, `shiftNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosSale` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `billNo` VARCHAR(191) NOT NULL,
    `shiftId` VARCHAR(191) NOT NULL,
    `soldById` TEXT NOT NULL,
    `soldByName` TEXT NOT NULL,
    `customerName` TEXT NULL,
    `customerPhone` TEXT NULL,
    `priceMode` VARCHAR(191) NOT NULL DEFAULT 'retail',
    `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `discount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `vatPercent` DECIMAL(6, 3) NOT NULL DEFAULT 0,
    `vatAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `paidTotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `dueAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `cashTendered` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `changeReturned` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `note` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PosSale_businessId_createdAt_idx`(`businessId`, `createdAt`),
    INDEX `PosSale_shiftId_idx`(`shiftId`),
    UNIQUE INDEX `PosSale_businessId_billNo_key`(`businessId`, `billNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosSaleItem` (
    `id` VARCHAR(191) NOT NULL,
    `saleId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `productName` TEXT NOT NULL,
    `barcode` TEXT NULL,
    `unitName` TEXT NULL,
    `batchId` TEXT NULL,
    `batchNo` TEXT NULL,
    `expiryDate` DATETIME(3) NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `packSize` DECIMAL(14, 3) NOT NULL DEFAULT 1,
    `unitPrice` DECIMAL(14, 2) NOT NULL,
    `unitCost` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `discount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `lineTotal` DECIMAL(14, 2) NOT NULL,
    `returnedQty` DECIMAL(14, 3) NOT NULL DEFAULT 0,

    INDEX `PosSaleItem_saleId_idx`(`saleId`),
    INDEX `PosSaleItem_productId_idx`(`productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosPayment` (
    `id` VARCHAR(191) NOT NULL,
    `saleId` VARCHAR(191) NOT NULL,
    `method` ENUM('CASH', 'BANK', 'MOBILE', 'DUE', 'EXCHANGE') NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `reference` TEXT NULL,

    INDEX `PosPayment_saleId_idx`(`saleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosReturn` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `returnNo` VARCHAR(191) NOT NULL,
    `kind` ENUM('RETURN', 'EXCHANGE') NOT NULL DEFAULT 'RETURN',
    `saleId` VARCHAR(191) NULL,
    `saleBillNo` TEXT NULL,
    `shiftId` VARCHAR(191) NOT NULL,
    `createdById` TEXT NOT NULL,
    `createdByName` TEXT NOT NULL,
    `refundMethod` ENUM('CASH', 'BANK', 'MOBILE', 'DUE', 'EXCHANGE') NOT NULL,
    `totalAmount` DECIMAL(14, 2) NOT NULL,
    `creditUsed` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `reason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PosReturn_businessId_createdAt_idx`(`businessId`, `createdAt`),
    INDEX `PosReturn_shiftId_idx`(`shiftId`),
    INDEX `PosReturn_saleId_idx`(`saleId`),
    UNIQUE INDEX `PosReturn_businessId_returnNo_key`(`businessId`, `returnNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosReturnItem` (
    `id` VARCHAR(191) NOT NULL,
    `returnId` VARCHAR(191) NOT NULL,
    `saleItemId` TEXT NULL,
    `productId` TEXT NOT NULL,
    `productName` TEXT NOT NULL,
    `batchId` TEXT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `unitPrice` DECIMAL(14, 2) NOT NULL,
    `lineTotal` DECIMAL(14, 2) NOT NULL,

    INDEX `PosReturnItem_returnId_idx`(`returnId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosBatch` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `batchNo` VARCHAR(191) NOT NULL,
    `expiryDate` DATETIME(3) NULL,
    `quantity` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `costPrice` DECIMAL(14, 4) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PosBatch_businessId_expiryDate_idx`(`businessId`, `expiryDate`),
    UNIQUE INDEX `PosBatch_businessId_productId_batchNo_key`(`businessId`, `productId`, `batchNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosStockMovement` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `batchId` TEXT NULL,
    `type` ENUM('PURCHASE', 'SALE', 'RETURN', 'ADJUST', 'PRODUCTION_IN', 'PRODUCTION_OUT') NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `refType` TEXT NULL,
    `refId` TEXT NULL,
    `note` TEXT NULL,
    `createdById` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PosStockMovement_businessId_createdAt_idx`(`businessId`, `createdAt`),
    INDEX `PosStockMovement_businessId_productId_idx`(`businessId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PosCashEntry` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `type` ENUM('SALE_CASH', 'REFUND_CASH', 'PURCHASE_PAYMENT', 'SUPPLIER_PAYMENT', 'EXPENSE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUST') NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `head` TEXT NULL,
    `narration` TEXT NULL,
    `refType` TEXT NULL,
    `refId` TEXT NULL,
    `voucherId` TEXT NULL,
    `createdById` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PosCashEntry_businessId_createdAt_idx`(`businessId`, `createdAt`),
    INDEX `PosCashEntry_businessId_type_idx`(`businessId`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `PosProduct` ADD CONSTRAINT `PosProduct_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosSupplier` ADD CONSTRAINT `PosSupplier_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosPurchase` ADD CONSTRAINT `PosPurchase_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosPurchase` ADD CONSTRAINT `PosPurchase_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `PosSupplier`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosPurchaseItem` ADD CONSTRAINT `PosPurchaseItem_purchaseId_fkey` FOREIGN KEY (`purchaseId`) REFERENCES `PosPurchase`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosRecipe` ADD CONSTRAINT `PosRecipe_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosRecipeLine` ADD CONSTRAINT `PosRecipeLine_recipeId_fkey` FOREIGN KEY (`recipeId`) REFERENCES `PosRecipe`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosProduction` ADD CONSTRAINT `PosProduction_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosProductionInput` ADD CONSTRAINT `PosProductionInput_productionId_fkey` FOREIGN KEY (`productionId`) REFERENCES `PosProduction`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosShift` ADD CONSTRAINT `PosShift_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosSale` ADD CONSTRAINT `PosSale_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosSale` ADD CONSTRAINT `PosSale_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `PosShift`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosSaleItem` ADD CONSTRAINT `PosSaleItem_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `PosSale`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosPayment` ADD CONSTRAINT `PosPayment_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `PosSale`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosReturn` ADD CONSTRAINT `PosReturn_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosReturn` ADD CONSTRAINT `PosReturn_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `PosSale`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosReturn` ADD CONSTRAINT `PosReturn_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `PosShift`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosReturnItem` ADD CONSTRAINT `PosReturnItem_returnId_fkey` FOREIGN KEY (`returnId`) REFERENCES `PosReturn`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosBatch` ADD CONSTRAINT `PosBatch_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosStockMovement` ADD CONSTRAINT `PosStockMovement_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PosCashEntry` ADD CONSTRAINT `PosCashEntry_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

