-- CreateTable
CREATE TABLE `RentedMillEmployee` (
    `id` VARCHAR(191) NOT NULL,
    `name` TEXT NOT NULL,
    `phone` TEXT NULL,
    `designation` TEXT NULL,
    `kind` VARCHAR(191) NOT NULL DEFAULT 'STAFF',
    `payCycle` VARCHAR(191) NOT NULL DEFAULT 'MONTHLY',
    `wageRate` DOUBLE NOT NULL DEFAULT 0,
    `otRate` DOUBLE NOT NULL DEFAULT 0,
    `joinDate` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RentedMillEmployee_kind_idx`(`kind`),
    INDEX `RentedMillEmployee_payCycle_idx`(`payCycle`),
    INDEX `RentedMillEmployee_isActive_idx`(`isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RentedMillAttendance` (
    `id` VARCHAR(191) NOT NULL,
    `employeeId` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PRESENT',
    `otHours` DOUBLE NOT NULL DEFAULT 0,
    `workNote` TEXT NULL,
    `dayWage` DOUBLE NOT NULL DEFAULT 0,
    `payrollId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RentedMillAttendance_date_idx`(`date`),
    INDEX `RentedMillAttendance_payrollId_idx`(`payrollId`),
    UNIQUE INDEX `RentedMillAttendance_employeeId_date_key`(`employeeId`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RentedMillAdvance` (
    `id` VARCHAR(191) NOT NULL,
    `employeeId` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `amount` DOUBLE NOT NULL,
    `recovered` DOUBLE NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED',
    `expenseId` TEXT NULL,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RentedMillAdvance_employeeId_idx`(`employeeId`),
    INDEX `RentedMillAdvance_date_idx`(`date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RentedMillPayroll` (
    `id` VARCHAR(191) NOT NULL,
    `payrollNo` VARCHAR(191) NOT NULL,
    `employeeId` VARCHAR(191) NOT NULL,
    `cycle` TEXT NOT NULL,
    `periodFrom` DATETIME(3) NOT NULL,
    `periodTo` DATETIME(3) NOT NULL,
    `paidDays` DOUBLE NOT NULL DEFAULT 0,
    `otHours` DOUBLE NOT NULL DEFAULT 0,
    `grossAmount` DOUBLE NOT NULL,
    `advanceDeducted` DOUBLE NOT NULL DEFAULT 0,
    `netAmount` DOUBLE NOT NULL,
    `paidDate` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED',
    `expenseId` TEXT NULL,
    `advanceAlloc` TEXT NULL,
    `notes` TEXT NULL,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `RentedMillPayroll_payrollNo_key`(`payrollNo`),
    INDEX `RentedMillPayroll_employeeId_idx`(`employeeId`),
    INDEX `RentedMillPayroll_periodFrom_idx`(`periodFrom`),
    INDEX `RentedMillPayroll_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `RentedMillAttendance` ADD CONSTRAINT `RentedMillAttendance_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `RentedMillEmployee`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RentedMillAttendance` ADD CONSTRAINT `RentedMillAttendance_payrollId_fkey` FOREIGN KEY (`payrollId`) REFERENCES `RentedMillPayroll`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RentedMillAdvance` ADD CONSTRAINT `RentedMillAdvance_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `RentedMillEmployee`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RentedMillPayroll` ADD CONSTRAINT `RentedMillPayroll_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `RentedMillEmployee`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

