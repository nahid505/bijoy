-- CreateTable
CREATE TABLE `BusinessPartner` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sharePercent` DECIMAL(7, 3) NOT NULL,
    `accountId` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `BusinessPartner_businessId_isActive_idx`(`businessId`, `isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProfitClosing` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `closingNo` VARCHAR(191) NOT NULL,
    `fromDate` DATETIME(3) NOT NULL,
    `toDate` DATETIME(3) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'CLOSED',
    `totalIncome` DECIMAL(14, 2) NOT NULL,
    `totalExpense` DECIMAL(14, 2) NOT NULL,
    `netProfit` DECIMAL(14, 2) NOT NULL,
    `totalSales` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `totalPurchase` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `openingStock` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `closingStock` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `previousLockDate` DATETIME(3) NULL,
    `note` VARCHAR(191) NULL,
    `closedById` VARCHAR(191) NOT NULL,
    `closedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reopenedById` VARCHAR(191) NULL,
    `reopenedAt` DATETIME(3) NULL,
    `reopenNote` VARCHAR(191) NULL,

    INDEX `ProfitClosing_businessId_toDate_idx`(`businessId`, `toDate`),
    UNIQUE INDEX `ProfitClosing_businessId_closingNo_key`(`businessId`, `closingNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProfitShare` (
    `id` VARCHAR(191) NOT NULL,
    `closingId` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NULL,
    `partnerName` VARCHAR(191) NOT NULL,
    `sharePercent` DECIMAL(7, 3) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `mode` VARCHAR(191) NOT NULL,
    `payAccountId` VARCHAR(191) NULL,
    `voucherId` VARCHAR(191) NULL,

    INDEX `ProfitShare_closingId_idx`(`closingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `BusinessPartner` ADD CONSTRAINT `BusinessPartner_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProfitClosing` ADD CONSTRAINT `ProfitClosing_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProfitShare` ADD CONSTRAINT `ProfitShare_closingId_fkey` FOREIGN KEY (`closingId`) REFERENCES `ProfitClosing`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
