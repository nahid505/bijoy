-- CreateTable
CREATE TABLE `PeriodClosing` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `cutoffDate` DATETIME(3) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'DRAFT',
    `digest` VARCHAR(191) NOT NULL,
    `excelAt` DATETIME(3) NULL,
    `excelName` VARCHAR(191) NULL,
    `printAt` DATETIME(3) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,
    `summary` TEXT NULL,

    INDEX `PeriodClosing_businessId_cutoffDate_idx`(`businessId`, `cutoffDate`),
    INDEX `PeriodClosing_businessId_status_idx`(`businessId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `PeriodClosing` ADD CONSTRAINT `PeriodClosing_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
