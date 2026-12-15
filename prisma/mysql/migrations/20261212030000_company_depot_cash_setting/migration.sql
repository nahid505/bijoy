-- AlterTable
ALTER TABLE `CompanyDepotCommission` ADD COLUMN `cashAccountId` TEXT NULL;

-- AlterTable
ALTER TABLE `CompanyDepotExpense` ADD COLUMN `cashAccountId` TEXT NULL;

-- CreateTable
CREATE TABLE `CompanyDepotSetting` (
    `businessId` VARCHAR(191) NOT NULL,
    `cashAccountId` TEXT NULL,
    `updatedById` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`businessId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CompanyDepotSetting` ADD CONSTRAINT `CompanyDepotSetting_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

