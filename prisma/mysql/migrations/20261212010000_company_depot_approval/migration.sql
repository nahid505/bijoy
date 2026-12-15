-- AlterTable
ALTER TABLE `CompanyDepotCommission` ADD COLUMN `reviewNote` TEXT NULL,
    ADD COLUMN `reviewedAt` DATETIME(3) NULL,
    ADD COLUMN `reviewedById` TEXT NULL,
    ADD COLUMN `reviewedByName` TEXT NULL,
    ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED';

-- AlterTable
ALTER TABLE `CompanyDepotExpense` ADD COLUMN `reviewNote` TEXT NULL,
    ADD COLUMN `reviewedAt` DATETIME(3) NULL,
    ADD COLUMN `reviewedById` TEXT NULL,
    ADD COLUMN `reviewedByName` TEXT NULL,
    ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED';

-- CreateIndex
CREATE INDEX `CompanyDepotCommission_businessId_status_date_idx` ON `CompanyDepotCommission`(`businessId`, `status`, `date`);

-- CreateIndex
CREATE INDEX `CompanyDepotExpense_businessId_status_date_idx` ON `CompanyDepotExpense`(`businessId`, `status`, `date`);

