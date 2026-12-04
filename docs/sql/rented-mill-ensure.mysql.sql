-- ============================================================================
-- Rented-mill schema "ensure" script (IDEMPOTENT) for MySQL 8 / MariaDB 10.6+
-- Generated from prisma/mysql/schema.prisma. Safe to run more than once:
--   * tables      -> CREATE TABLE IF NOT EXISTS
--   * columns     -> ADD COLUMN only when information_schema says it is missing
--   * indexes     -> ADD INDEX only when missing
--   * foreign keys-> ADD CONSTRAINT only when missing
-- Existing data is never modified or dropped.
--
-- Why it exists: commit 215b277 added the RentedMill* tables inside the already-applied
-- baseline migration, so `prisma migrate deploy` skipped them on databases created earlier.
--
-- HOW TO RUN (take a backup first: cPanel > Backup, or `mysqldump`):
--   A) phpMyAdmin: select the app database > SQL tab > paste this whole file > Go.
--   B) cPanel Terminal / SSH:
--        mysql --default-character-set=utf8mb4 -u CPANEL_USER_DBUSER -p CPANEL_USER_DBNAME < rented-mill-ensure.mysql.sql
--   Then restart the Node.js app (cPanel > Setup Node.js App > Restart).
-- Verify afterwards:  SHOW TABLES LIKE 'RentedMill%';   -- expect 11 rows
-- ============================================================================

-- 0) Client encoding (required: the Bengali column defaults must be read as utf8mb4)
SET NAMES utf8mb4;

-- 1) Tables
CREATE TABLE IF NOT EXISTS `RentedMillSettings` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `millName` VARCHAR(191) NOT NULL DEFAULT 'শুভংকর অটো রাইস মিল',
    `millAddress` VARCHAR(191) NOT NULL DEFAULT 'দিনাজপুর',
    `millPhone` VARCHAR(191) NOT NULL DEFAULT '01763921505',
    `monthlyRent` DOUBLE NOT NULL DEFAULT 280000,
    `partner1Name` VARCHAR(191) NOT NULL DEFAULT 'নাহিদ হাসান',
    `partner1Share` DOUBLE NOT NULL DEFAULT 50.0,
    `partner2Name` VARCHAR(191) NOT NULL DEFAULT 'পার্টনার',
    `partner2Share` DOUBLE NOT NULL DEFAULT 50.0,
    `defaultMillingRate` DOUBLE NOT NULL DEFAULT 100,
    `dryerNames` VARCHAR(191) NOT NULL DEFAULT '["ডায়ার-১","ডায়ার-২","ডায়ার-৩","ডায়ার-৪"]',
    `expenseCategories` VARCHAR(191) NOT NULL DEFAULT '["মাসিক মিল ভাড়া","বিদ্যুৎ বিল","লেবার খরচ","কর্মচারীর বেতন","যন্ত্রাংশ ক্রয়","অন্যান্য খরচ"]',
    `accountantUserId` TEXT NULL,
    `partnerUserId` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillParty` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `phone` TEXT NULL,
    `address` TEXT NULL,
    `isSelfParty` BOOLEAN NOT NULL DEFAULT false,
    `openingBalance` DOUBLE NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RentedMillParty_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillBill` (
    `id` VARCHAR(191) NOT NULL,
    `billNo` VARCHAR(191) NOT NULL,
    `partyId` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `paddyQuantity` DOUBLE NOT NULL,
    `unit` VARCHAR(191) NOT NULL DEFAULT 'বস্তা',
    `millingRate` DOUBLE NOT NULL,
    `totalAmount` DOUBLE NOT NULL,
    `paidAmount` DOUBLE NOT NULL DEFAULT 0,
    `dueAmount` DOUBLE NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED',
    `notes` TEXT NULL,
    `settlementId` VARCHAR(191) NULL,
    `isSettled` BOOLEAN NOT NULL DEFAULT false,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentedMillBill_billNo_key`(`billNo`),
    INDEX `RentedMillBill_partyId_idx`(`partyId`),
    INDEX `RentedMillBill_date_idx`(`date`),
    INDEX `RentedMillBill_status_idx`(`status`),
    INDEX `RentedMillBill_isSettled_idx`(`isSettled`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillByproductSale` (
    `id` VARCHAR(191) NOT NULL,
    `invoiceNo` VARCHAR(191) NOT NULL,
    `customerName` TEXT NOT NULL,
    `customerPhone` TEXT NULL,
    `productType` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `quantity` DOUBLE NOT NULL,
    `unit` VARCHAR(191) NOT NULL DEFAULT 'কেজি',
    `rate` DOUBLE NOT NULL,
    `totalAmount` DOUBLE NOT NULL,
    `paidAmount` DOUBLE NOT NULL DEFAULT 0,
    `dueAmount` DOUBLE NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED',
    `notes` TEXT NULL,
    `settlementId` VARCHAR(191) NULL,
    `isSettled` BOOLEAN NOT NULL DEFAULT false,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentedMillByproductSale_invoiceNo_key`(`invoiceNo`),
    INDEX `RentedMillByproductSale_productType_idx`(`productType`),
    INDEX `RentedMillByproductSale_date_idx`(`date`),
    INDEX `RentedMillByproductSale_status_idx`(`status`),
    INDEX `RentedMillByproductSale_isSettled_idx`(`isSettled`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillExpense` (
    `id` VARCHAR(191) NOT NULL,
    `expenseNo` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `category` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `amount` DOUBLE NOT NULL,
    `paidTo` TEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED',
    `settlementId` VARCHAR(191) NULL,
    `isSettled` BOOLEAN NOT NULL DEFAULT false,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentedMillExpense_expenseNo_key`(`expenseNo`),
    INDEX `RentedMillExpense_category_idx`(`category`),
    INDEX `RentedMillExpense_date_idx`(`date`),
    INDEX `RentedMillExpense_status_idx`(`status`),
    INDEX `RentedMillExpense_isSettled_idx`(`isSettled`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillPayment` (
    `id` VARCHAR(191) NOT NULL,
    `receiptNo` VARCHAR(191) NOT NULL,
    `partyId` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `amount` DOUBLE NOT NULL,
    `paymentMethod` VARCHAR(191) NOT NULL DEFAULT 'নগদ',
    `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED',
    `notes` TEXT NULL,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentedMillPayment_receiptNo_key`(`receiptNo`),
    INDEX `RentedMillPayment_partyId_idx`(`partyId`),
    INDEX `RentedMillPayment_date_idx`(`date`),
    INDEX `RentedMillPayment_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillPaddyReceipt` (
    `id` VARCHAR(191) NOT NULL,
    `receiptNo` VARCHAR(191) NOT NULL,
    `partyId` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `receiptTime` TEXT NULL,
    `paddyName` TEXT NOT NULL,
    `juteBags` INTEGER NOT NULL DEFAULT 0,
    `plasticBags` INTEGER NOT NULL DEFAULT 0,
    `bagsCount` INTEGER NOT NULL,
    `sklWeight` DOUBLE NOT NULL,
    `dhaltaKg` DOUBLE NOT NULL DEFAULT 0,
    `netSklKg` DOUBLE NOT NULL DEFAULT 0,
    `standardBags75kg` DOUBLE NOT NULL,
    `ratePerStandardBag` DOUBLE NOT NULL DEFAULT 100,
    `totalBillAmount` DOUBLE NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED',
    `notes` TEXT NULL,
    `settlementId` VARCHAR(191) NULL,
    `isSettled` BOOLEAN NOT NULL DEFAULT false,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentedMillPaddyReceipt_receiptNo_key`(`receiptNo`),
    INDEX `RentedMillPaddyReceipt_partyId_idx`(`partyId`),
    INDEX `RentedMillPaddyReceipt_date_idx`(`date`),
    INDEX `RentedMillPaddyReceipt_status_idx`(`status`),
    INDEX `RentedMillPaddyReceipt_isSettled_idx`(`isSettled`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillDryerMilling` (
    `id` VARCHAR(191) NOT NULL,
    `entryNo` VARCHAR(191) NOT NULL,
    `partyId` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `dryerNo` TEXT NOT NULL,
    `usedBags` DOUBLE NOT NULL,
    `milledKg` DOUBLE NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'APPROVED',
    `notes` TEXT NULL,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentedMillDryerMilling_entryNo_key`(`entryNo`),
    INDEX `RentedMillDryerMilling_partyId_idx`(`partyId`),
    INDEX `RentedMillDryerMilling_date_idx`(`date`),
    INDEX `RentedMillDryerMilling_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillSettlement` (
    `id` VARCHAR(191) NOT NULL,
    `settlementNo` VARCHAR(191) NOT NULL,
    `fromDate` DATETIME(3) NOT NULL,
    `toDate` DATETIME(3) NOT NULL,
    `totalMillingIncome` DOUBLE NOT NULL DEFAULT 0,
    `totalByproductIncome` DOUBLE NOT NULL DEFAULT 0,
    `totalIncome` DOUBLE NOT NULL DEFAULT 0,
    `totalRentExpense` DOUBLE NOT NULL DEFAULT 0,
    `totalOtherExpense` DOUBLE NOT NULL DEFAULT 0,
    `totalExpense` DOUBLE NOT NULL DEFAULT 0,
    `netProfit` DOUBLE NOT NULL DEFAULT 0,
    `partner1Name` VARCHAR(191) NOT NULL DEFAULT 'নাহিদ হাসান',
    `partner1Share` DOUBLE NOT NULL DEFAULT 50.0,
    `partner1Amount` DOUBLE NOT NULL DEFAULT 0,
    `partner2Name` VARCHAR(191) NOT NULL DEFAULT 'পার্টনার',
    `partner2Share` DOUBLE NOT NULL DEFAULT 50.0,
    `partner2Amount` DOUBLE NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'SETTLED',
    `notes` TEXT NULL,
    `settledByName` TEXT NOT NULL,
    `settledByUserId` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentedMillSettlement_settlementNo_key`(`settlementNo`),
    INDEX `RentedMillSettlement_fromDate_toDate_idx`(`fromDate`, `toDate`),
    INDEX `RentedMillSettlement_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillBankAccount` (
    `id` VARCHAR(191) NOT NULL,
    `bankName` VARCHAR(191) NOT NULL,
    `accountName` TEXT NULL,
    `accountNumber` VARCHAR(191) NOT NULL,
    `branchName` TEXT NULL,
    `openingBalance` DOUBLE NOT NULL DEFAULT 0,
    `currentBalance` DOUBLE NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RentedMillBankAccount_bankName_idx`(`bankName`),
    INDEX `RentedMillBankAccount_accountNumber_idx`(`accountNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RentedMillFundTransaction` (
    `id` VARCHAR(191) NOT NULL,
    `transactionNo` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `partyType` VARCHAR(191) NOT NULL,
    `partnerName` TEXT NULL,
    `transactionType` VARCHAR(191) NOT NULL,
    `medium` VARCHAR(191) NOT NULL DEFAULT 'CASH',
    `bankAccountId` VARCHAR(191) NULL,
    `amount` DOUBLE NOT NULL,
    `reference` TEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `rejectedReason` TEXT NULL,
    `createdByName` TEXT NOT NULL,
    `createdByUserId` TEXT NULL,
    `approvedByName` TEXT NULL,
    `approvedByUserId` TEXT NULL,
    `approvedAt` DATETIME(3) NULL,
    `settlementId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentedMillFundTransaction_transactionNo_key`(`transactionNo`),
    INDEX `RentedMillFundTransaction_partyType_idx`(`partyType`),
    INDEX `RentedMillFundTransaction_transactionType_idx`(`transactionType`),
    INDEX `RentedMillFundTransaction_medium_idx`(`medium`),
    INDEX `RentedMillFundTransaction_date_idx`(`date`),
    INDEX `RentedMillFundTransaction_status_idx`(`status`),
    INDEX `RentedMillFundTransaction_bankAccountId_idx`(`bankAccountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 2) Columns (added only if missing)

-- RentedMillSettings.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `id` INTEGER NOT NULL DEFAULT 1', 'SELECT 1'));
PREPARE st1 FROM @s; EXECUTE st1; DEALLOCATE PREPARE st1;

-- RentedMillSettings.millName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'millName') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `millName` VARCHAR(191) NOT NULL DEFAULT ''শুভংকর অটো রাইস মিল''', 'SELECT 1'));
PREPARE st2 FROM @s; EXECUTE st2; DEALLOCATE PREPARE st2;

-- RentedMillSettings.millAddress
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'millAddress') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `millAddress` VARCHAR(191) NOT NULL DEFAULT ''দিনাজপুর''', 'SELECT 1'));
PREPARE st3 FROM @s; EXECUTE st3; DEALLOCATE PREPARE st3;

-- RentedMillSettings.millPhone
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'millPhone') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `millPhone` VARCHAR(191) NOT NULL DEFAULT ''01763921505''', 'SELECT 1'));
PREPARE st4 FROM @s; EXECUTE st4; DEALLOCATE PREPARE st4;

-- RentedMillSettings.monthlyRent
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'monthlyRent') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `monthlyRent` DOUBLE NOT NULL DEFAULT 280000', 'SELECT 1'));
PREPARE st5 FROM @s; EXECUTE st5; DEALLOCATE PREPARE st5;

-- RentedMillSettings.partner1Name
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'partner1Name') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `partner1Name` VARCHAR(191) NOT NULL DEFAULT ''নাহিদ হাসান''', 'SELECT 1'));
PREPARE st6 FROM @s; EXECUTE st6; DEALLOCATE PREPARE st6;

-- RentedMillSettings.partner1Share
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'partner1Share') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `partner1Share` DOUBLE NOT NULL DEFAULT 50.0', 'SELECT 1'));
PREPARE st7 FROM @s; EXECUTE st7; DEALLOCATE PREPARE st7;

-- RentedMillSettings.partner2Name
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'partner2Name') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `partner2Name` VARCHAR(191) NOT NULL DEFAULT ''পার্টনার''', 'SELECT 1'));
PREPARE st8 FROM @s; EXECUTE st8; DEALLOCATE PREPARE st8;

-- RentedMillSettings.partner2Share
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'partner2Share') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `partner2Share` DOUBLE NOT NULL DEFAULT 50.0', 'SELECT 1'));
PREPARE st9 FROM @s; EXECUTE st9; DEALLOCATE PREPARE st9;

-- RentedMillSettings.defaultMillingRate
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'defaultMillingRate') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `defaultMillingRate` DOUBLE NOT NULL DEFAULT 100', 'SELECT 1'));
PREPARE st10 FROM @s; EXECUTE st10; DEALLOCATE PREPARE st10;

-- RentedMillSettings.dryerNames
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'dryerNames') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `dryerNames` VARCHAR(191) NOT NULL DEFAULT ''["ডায়ার-১","ডায়ার-২","ডায়ার-৩","ডায়ার-৪"]''', 'SELECT 1'));
PREPARE st11 FROM @s; EXECUTE st11; DEALLOCATE PREPARE st11;

-- RentedMillSettings.expenseCategories
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'expenseCategories') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `expenseCategories` VARCHAR(191) NOT NULL DEFAULT ''["মাসিক মিল ভাড়া","বিদ্যুৎ বিল","লেবার খরচ","কর্মচারীর বেতন","যন্ত্রাংশ ক্রয়","অন্যান্য খরচ"]''', 'SELECT 1'));
PREPARE st12 FROM @s; EXECUTE st12; DEALLOCATE PREPARE st12;

-- RentedMillSettings.accountantUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'accountantUserId') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `accountantUserId` TEXT NULL', 'SELECT 1'));
PREPARE st13 FROM @s; EXECUTE st13; DEALLOCATE PREPARE st13;

-- RentedMillSettings.partnerUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'partnerUserId') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `partnerUserId` TEXT NULL', 'SELECT 1'));
PREPARE st14 FROM @s; EXECUTE st14; DEALLOCATE PREPARE st14;

-- RentedMillSettings.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettings' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillSettings` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st15 FROM @s; EXECUTE st15; DEALLOCATE PREPARE st15;

-- RentedMillParty.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillParty` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st16 FROM @s; EXECUTE st16; DEALLOCATE PREPARE st16;

-- RentedMillParty.name
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND COLUMN_NAME = 'name') = 0, 'ALTER TABLE `RentedMillParty` ADD COLUMN `name` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st17 FROM @s; EXECUTE st17; DEALLOCATE PREPARE st17;

-- RentedMillParty.phone
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND COLUMN_NAME = 'phone') = 0, 'ALTER TABLE `RentedMillParty` ADD COLUMN `phone` TEXT NULL', 'SELECT 1'));
PREPARE st18 FROM @s; EXECUTE st18; DEALLOCATE PREPARE st18;

-- RentedMillParty.address
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND COLUMN_NAME = 'address') = 0, 'ALTER TABLE `RentedMillParty` ADD COLUMN `address` TEXT NULL', 'SELECT 1'));
PREPARE st19 FROM @s; EXECUTE st19; DEALLOCATE PREPARE st19;

-- RentedMillParty.isSelfParty
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND COLUMN_NAME = 'isSelfParty') = 0, 'ALTER TABLE `RentedMillParty` ADD COLUMN `isSelfParty` BOOLEAN NOT NULL DEFAULT false', 'SELECT 1'));
PREPARE st20 FROM @s; EXECUTE st20; DEALLOCATE PREPARE st20;

-- RentedMillParty.openingBalance
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND COLUMN_NAME = 'openingBalance') = 0, 'ALTER TABLE `RentedMillParty` ADD COLUMN `openingBalance` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st21 FROM @s; EXECUTE st21; DEALLOCATE PREPARE st21;

-- RentedMillParty.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillParty` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st22 FROM @s; EXECUTE st22; DEALLOCATE PREPARE st22;

-- RentedMillParty.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillParty` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st23 FROM @s; EXECUTE st23; DEALLOCATE PREPARE st23;

-- RentedMillBill.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st24 FROM @s; EXECUTE st24; DEALLOCATE PREPARE st24;

-- RentedMillBill.billNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'billNo') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `billNo` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st25 FROM @s; EXECUTE st25; DEALLOCATE PREPARE st25;

-- RentedMillBill.partyId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'partyId') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `partyId` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st26 FROM @s; EXECUTE st26; DEALLOCATE PREPARE st26;

-- RentedMillBill.date
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'date') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st27 FROM @s; EXECUTE st27; DEALLOCATE PREPARE st27;

-- RentedMillBill.paddyQuantity
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'paddyQuantity') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `paddyQuantity` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st28 FROM @s; EXECUTE st28; DEALLOCATE PREPARE st28;

-- RentedMillBill.unit
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'unit') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `unit` VARCHAR(191) NOT NULL DEFAULT ''বস্তা''', 'SELECT 1'));
PREPARE st29 FROM @s; EXECUTE st29; DEALLOCATE PREPARE st29;

-- RentedMillBill.millingRate
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'millingRate') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `millingRate` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st30 FROM @s; EXECUTE st30; DEALLOCATE PREPARE st30;

-- RentedMillBill.totalAmount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'totalAmount') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `totalAmount` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st31 FROM @s; EXECUTE st31; DEALLOCATE PREPARE st31;

-- RentedMillBill.paidAmount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'paidAmount') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `paidAmount` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st32 FROM @s; EXECUTE st32; DEALLOCATE PREPARE st32;

-- RentedMillBill.dueAmount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'dueAmount') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `dueAmount` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st33 FROM @s; EXECUTE st33; DEALLOCATE PREPARE st33;

-- RentedMillBill.status
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'status') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT ''APPROVED''', 'SELECT 1'));
PREPARE st34 FROM @s; EXECUTE st34; DEALLOCATE PREPARE st34;

-- RentedMillBill.notes
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'notes') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `notes` TEXT NULL', 'SELECT 1'));
PREPARE st35 FROM @s; EXECUTE st35; DEALLOCATE PREPARE st35;

-- RentedMillBill.settlementId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'settlementId') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `settlementId` VARCHAR(191) NULL', 'SELECT 1'));
PREPARE st36 FROM @s; EXECUTE st36; DEALLOCATE PREPARE st36;

-- RentedMillBill.isSettled
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'isSettled') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `isSettled` BOOLEAN NOT NULL DEFAULT false', 'SELECT 1'));
PREPARE st37 FROM @s; EXECUTE st37; DEALLOCATE PREPARE st37;

-- RentedMillBill.createdByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'createdByName') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `createdByName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st38 FROM @s; EXECUTE st38; DEALLOCATE PREPARE st38;

-- RentedMillBill.createdByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'createdByUserId') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `createdByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st39 FROM @s; EXECUTE st39; DEALLOCATE PREPARE st39;

-- RentedMillBill.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st40 FROM @s; EXECUTE st40; DEALLOCATE PREPARE st40;

-- RentedMillBill.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillBill` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st41 FROM @s; EXECUTE st41; DEALLOCATE PREPARE st41;

-- RentedMillByproductSale.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st42 FROM @s; EXECUTE st42; DEALLOCATE PREPARE st42;

-- RentedMillByproductSale.invoiceNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'invoiceNo') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `invoiceNo` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st43 FROM @s; EXECUTE st43; DEALLOCATE PREPARE st43;

-- RentedMillByproductSale.customerName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'customerName') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `customerName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st44 FROM @s; EXECUTE st44; DEALLOCATE PREPARE st44;

-- RentedMillByproductSale.customerPhone
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'customerPhone') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `customerPhone` TEXT NULL', 'SELECT 1'));
PREPARE st45 FROM @s; EXECUTE st45; DEALLOCATE PREPARE st45;

-- RentedMillByproductSale.productType
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'productType') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `productType` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st46 FROM @s; EXECUTE st46; DEALLOCATE PREPARE st46;

-- RentedMillByproductSale.date
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'date') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st47 FROM @s; EXECUTE st47; DEALLOCATE PREPARE st47;

-- RentedMillByproductSale.quantity
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'quantity') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `quantity` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st48 FROM @s; EXECUTE st48; DEALLOCATE PREPARE st48;

-- RentedMillByproductSale.unit
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'unit') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `unit` VARCHAR(191) NOT NULL DEFAULT ''কেজি''', 'SELECT 1'));
PREPARE st49 FROM @s; EXECUTE st49; DEALLOCATE PREPARE st49;

-- RentedMillByproductSale.rate
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'rate') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `rate` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st50 FROM @s; EXECUTE st50; DEALLOCATE PREPARE st50;

-- RentedMillByproductSale.totalAmount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'totalAmount') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `totalAmount` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st51 FROM @s; EXECUTE st51; DEALLOCATE PREPARE st51;

-- RentedMillByproductSale.paidAmount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'paidAmount') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `paidAmount` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st52 FROM @s; EXECUTE st52; DEALLOCATE PREPARE st52;

-- RentedMillByproductSale.dueAmount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'dueAmount') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `dueAmount` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st53 FROM @s; EXECUTE st53; DEALLOCATE PREPARE st53;

-- RentedMillByproductSale.status
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'status') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT ''APPROVED''', 'SELECT 1'));
PREPARE st54 FROM @s; EXECUTE st54; DEALLOCATE PREPARE st54;

-- RentedMillByproductSale.notes
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'notes') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `notes` TEXT NULL', 'SELECT 1'));
PREPARE st55 FROM @s; EXECUTE st55; DEALLOCATE PREPARE st55;

-- RentedMillByproductSale.settlementId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'settlementId') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `settlementId` VARCHAR(191) NULL', 'SELECT 1'));
PREPARE st56 FROM @s; EXECUTE st56; DEALLOCATE PREPARE st56;

-- RentedMillByproductSale.isSettled
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'isSettled') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `isSettled` BOOLEAN NOT NULL DEFAULT false', 'SELECT 1'));
PREPARE st57 FROM @s; EXECUTE st57; DEALLOCATE PREPARE st57;

-- RentedMillByproductSale.createdByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'createdByName') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `createdByName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st58 FROM @s; EXECUTE st58; DEALLOCATE PREPARE st58;

-- RentedMillByproductSale.createdByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'createdByUserId') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `createdByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st59 FROM @s; EXECUTE st59; DEALLOCATE PREPARE st59;

-- RentedMillByproductSale.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st60 FROM @s; EXECUTE st60; DEALLOCATE PREPARE st60;

-- RentedMillByproductSale.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st61 FROM @s; EXECUTE st61; DEALLOCATE PREPARE st61;

-- RentedMillExpense.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st62 FROM @s; EXECUTE st62; DEALLOCATE PREPARE st62;

-- RentedMillExpense.expenseNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'expenseNo') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `expenseNo` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st63 FROM @s; EXECUTE st63; DEALLOCATE PREPARE st63;

-- RentedMillExpense.date
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'date') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st64 FROM @s; EXECUTE st64; DEALLOCATE PREPARE st64;

-- RentedMillExpense.category
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'category') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `category` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st65 FROM @s; EXECUTE st65; DEALLOCATE PREPARE st65;

-- RentedMillExpense.description
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'description') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `description` TEXT NULL', 'SELECT 1'));
PREPARE st66 FROM @s; EXECUTE st66; DEALLOCATE PREPARE st66;

-- RentedMillExpense.amount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'amount') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `amount` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st67 FROM @s; EXECUTE st67; DEALLOCATE PREPARE st67;

-- RentedMillExpense.paidTo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'paidTo') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `paidTo` TEXT NULL', 'SELECT 1'));
PREPARE st68 FROM @s; EXECUTE st68; DEALLOCATE PREPARE st68;

-- RentedMillExpense.status
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'status') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT ''APPROVED''', 'SELECT 1'));
PREPARE st69 FROM @s; EXECUTE st69; DEALLOCATE PREPARE st69;

-- RentedMillExpense.settlementId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'settlementId') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `settlementId` VARCHAR(191) NULL', 'SELECT 1'));
PREPARE st70 FROM @s; EXECUTE st70; DEALLOCATE PREPARE st70;

-- RentedMillExpense.isSettled
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'isSettled') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `isSettled` BOOLEAN NOT NULL DEFAULT false', 'SELECT 1'));
PREPARE st71 FROM @s; EXECUTE st71; DEALLOCATE PREPARE st71;

-- RentedMillExpense.createdByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'createdByName') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `createdByName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st72 FROM @s; EXECUTE st72; DEALLOCATE PREPARE st72;

-- RentedMillExpense.createdByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'createdByUserId') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `createdByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st73 FROM @s; EXECUTE st73; DEALLOCATE PREPARE st73;

-- RentedMillExpense.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st74 FROM @s; EXECUTE st74; DEALLOCATE PREPARE st74;

-- RentedMillExpense.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillExpense` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st75 FROM @s; EXECUTE st75; DEALLOCATE PREPARE st75;

-- RentedMillPayment.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st76 FROM @s; EXECUTE st76; DEALLOCATE PREPARE st76;

-- RentedMillPayment.receiptNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'receiptNo') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `receiptNo` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st77 FROM @s; EXECUTE st77; DEALLOCATE PREPARE st77;

-- RentedMillPayment.partyId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'partyId') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `partyId` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st78 FROM @s; EXECUTE st78; DEALLOCATE PREPARE st78;

-- RentedMillPayment.date
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'date') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st79 FROM @s; EXECUTE st79; DEALLOCATE PREPARE st79;

-- RentedMillPayment.amount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'amount') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `amount` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st80 FROM @s; EXECUTE st80; DEALLOCATE PREPARE st80;

-- RentedMillPayment.paymentMethod
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'paymentMethod') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `paymentMethod` VARCHAR(191) NOT NULL DEFAULT ''নগদ''', 'SELECT 1'));
PREPARE st81 FROM @s; EXECUTE st81; DEALLOCATE PREPARE st81;

-- RentedMillPayment.status
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'status') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT ''APPROVED''', 'SELECT 1'));
PREPARE st82 FROM @s; EXECUTE st82; DEALLOCATE PREPARE st82;

-- RentedMillPayment.notes
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'notes') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `notes` TEXT NULL', 'SELECT 1'));
PREPARE st83 FROM @s; EXECUTE st83; DEALLOCATE PREPARE st83;

-- RentedMillPayment.createdByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'createdByName') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `createdByName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st84 FROM @s; EXECUTE st84; DEALLOCATE PREPARE st84;

-- RentedMillPayment.createdByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'createdByUserId') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `createdByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st85 FROM @s; EXECUTE st85; DEALLOCATE PREPARE st85;

-- RentedMillPayment.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st86 FROM @s; EXECUTE st86; DEALLOCATE PREPARE st86;

-- RentedMillPayment.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillPayment` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st87 FROM @s; EXECUTE st87; DEALLOCATE PREPARE st87;

-- RentedMillPaddyReceipt.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st88 FROM @s; EXECUTE st88; DEALLOCATE PREPARE st88;

-- RentedMillPaddyReceipt.receiptNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'receiptNo') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `receiptNo` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st89 FROM @s; EXECUTE st89; DEALLOCATE PREPARE st89;

-- RentedMillPaddyReceipt.partyId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'partyId') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `partyId` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st90 FROM @s; EXECUTE st90; DEALLOCATE PREPARE st90;

-- RentedMillPaddyReceipt.date
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'date') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st91 FROM @s; EXECUTE st91; DEALLOCATE PREPARE st91;

-- RentedMillPaddyReceipt.receiptTime
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'receiptTime') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `receiptTime` TEXT NULL', 'SELECT 1'));
PREPARE st92 FROM @s; EXECUTE st92; DEALLOCATE PREPARE st92;

-- RentedMillPaddyReceipt.paddyName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'paddyName') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `paddyName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st93 FROM @s; EXECUTE st93; DEALLOCATE PREPARE st93;

-- RentedMillPaddyReceipt.juteBags
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'juteBags') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `juteBags` INTEGER NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st94 FROM @s; EXECUTE st94; DEALLOCATE PREPARE st94;

-- RentedMillPaddyReceipt.plasticBags
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'plasticBags') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `plasticBags` INTEGER NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st95 FROM @s; EXECUTE st95; DEALLOCATE PREPARE st95;

-- RentedMillPaddyReceipt.bagsCount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'bagsCount') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `bagsCount` INTEGER NOT NULL', 'SELECT 1'));
PREPARE st96 FROM @s; EXECUTE st96; DEALLOCATE PREPARE st96;

-- RentedMillPaddyReceipt.sklWeight
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'sklWeight') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `sklWeight` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st97 FROM @s; EXECUTE st97; DEALLOCATE PREPARE st97;

-- RentedMillPaddyReceipt.dhaltaKg
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'dhaltaKg') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `dhaltaKg` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st98 FROM @s; EXECUTE st98; DEALLOCATE PREPARE st98;

-- RentedMillPaddyReceipt.netSklKg
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'netSklKg') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `netSklKg` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st99 FROM @s; EXECUTE st99; DEALLOCATE PREPARE st99;

-- RentedMillPaddyReceipt.standardBags75kg
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'standardBags75kg') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `standardBags75kg` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st100 FROM @s; EXECUTE st100; DEALLOCATE PREPARE st100;

-- RentedMillPaddyReceipt.ratePerStandardBag
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'ratePerStandardBag') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `ratePerStandardBag` DOUBLE NOT NULL DEFAULT 100', 'SELECT 1'));
PREPARE st101 FROM @s; EXECUTE st101; DEALLOCATE PREPARE st101;

-- RentedMillPaddyReceipt.totalBillAmount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'totalBillAmount') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `totalBillAmount` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st102 FROM @s; EXECUTE st102; DEALLOCATE PREPARE st102;

-- RentedMillPaddyReceipt.status
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'status') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT ''APPROVED''', 'SELECT 1'));
PREPARE st103 FROM @s; EXECUTE st103; DEALLOCATE PREPARE st103;

-- RentedMillPaddyReceipt.notes
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'notes') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `notes` TEXT NULL', 'SELECT 1'));
PREPARE st104 FROM @s; EXECUTE st104; DEALLOCATE PREPARE st104;

-- RentedMillPaddyReceipt.settlementId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'settlementId') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `settlementId` VARCHAR(191) NULL', 'SELECT 1'));
PREPARE st105 FROM @s; EXECUTE st105; DEALLOCATE PREPARE st105;

-- RentedMillPaddyReceipt.isSettled
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'isSettled') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `isSettled` BOOLEAN NOT NULL DEFAULT false', 'SELECT 1'));
PREPARE st106 FROM @s; EXECUTE st106; DEALLOCATE PREPARE st106;

-- RentedMillPaddyReceipt.createdByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'createdByName') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `createdByName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st107 FROM @s; EXECUTE st107; DEALLOCATE PREPARE st107;

-- RentedMillPaddyReceipt.createdByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'createdByUserId') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `createdByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st108 FROM @s; EXECUTE st108; DEALLOCATE PREPARE st108;

-- RentedMillPaddyReceipt.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st109 FROM @s; EXECUTE st109; DEALLOCATE PREPARE st109;

-- RentedMillPaddyReceipt.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st110 FROM @s; EXECUTE st110; DEALLOCATE PREPARE st110;

-- RentedMillDryerMilling.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st111 FROM @s; EXECUTE st111; DEALLOCATE PREPARE st111;

-- RentedMillDryerMilling.entryNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'entryNo') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `entryNo` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st112 FROM @s; EXECUTE st112; DEALLOCATE PREPARE st112;

-- RentedMillDryerMilling.partyId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'partyId') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `partyId` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st113 FROM @s; EXECUTE st113; DEALLOCATE PREPARE st113;

-- RentedMillDryerMilling.date
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'date') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st114 FROM @s; EXECUTE st114; DEALLOCATE PREPARE st114;

-- RentedMillDryerMilling.dryerNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'dryerNo') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `dryerNo` TEXT NOT NULL', 'SELECT 1'));
PREPARE st115 FROM @s; EXECUTE st115; DEALLOCATE PREPARE st115;

-- RentedMillDryerMilling.usedBags
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'usedBags') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `usedBags` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st116 FROM @s; EXECUTE st116; DEALLOCATE PREPARE st116;

-- RentedMillDryerMilling.milledKg
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'milledKg') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `milledKg` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st117 FROM @s; EXECUTE st117; DEALLOCATE PREPARE st117;

-- RentedMillDryerMilling.status
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'status') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT ''APPROVED''', 'SELECT 1'));
PREPARE st118 FROM @s; EXECUTE st118; DEALLOCATE PREPARE st118;

-- RentedMillDryerMilling.notes
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'notes') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `notes` TEXT NULL', 'SELECT 1'));
PREPARE st119 FROM @s; EXECUTE st119; DEALLOCATE PREPARE st119;

-- RentedMillDryerMilling.createdByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'createdByName') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `createdByName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st120 FROM @s; EXECUTE st120; DEALLOCATE PREPARE st120;

-- RentedMillDryerMilling.createdByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'createdByUserId') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `createdByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st121 FROM @s; EXECUTE st121; DEALLOCATE PREPARE st121;

-- RentedMillDryerMilling.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st122 FROM @s; EXECUTE st122; DEALLOCATE PREPARE st122;

-- RentedMillDryerMilling.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st123 FROM @s; EXECUTE st123; DEALLOCATE PREPARE st123;

-- RentedMillSettlement.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st124 FROM @s; EXECUTE st124; DEALLOCATE PREPARE st124;

-- RentedMillSettlement.settlementNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'settlementNo') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `settlementNo` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st125 FROM @s; EXECUTE st125; DEALLOCATE PREPARE st125;

-- RentedMillSettlement.fromDate
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'fromDate') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `fromDate` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st126 FROM @s; EXECUTE st126; DEALLOCATE PREPARE st126;

-- RentedMillSettlement.toDate
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'toDate') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `toDate` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st127 FROM @s; EXECUTE st127; DEALLOCATE PREPARE st127;

-- RentedMillSettlement.totalMillingIncome
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'totalMillingIncome') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `totalMillingIncome` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st128 FROM @s; EXECUTE st128; DEALLOCATE PREPARE st128;

-- RentedMillSettlement.totalByproductIncome
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'totalByproductIncome') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `totalByproductIncome` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st129 FROM @s; EXECUTE st129; DEALLOCATE PREPARE st129;

-- RentedMillSettlement.totalIncome
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'totalIncome') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `totalIncome` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st130 FROM @s; EXECUTE st130; DEALLOCATE PREPARE st130;

-- RentedMillSettlement.totalRentExpense
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'totalRentExpense') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `totalRentExpense` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st131 FROM @s; EXECUTE st131; DEALLOCATE PREPARE st131;

-- RentedMillSettlement.totalOtherExpense
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'totalOtherExpense') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `totalOtherExpense` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st132 FROM @s; EXECUTE st132; DEALLOCATE PREPARE st132;

-- RentedMillSettlement.totalExpense
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'totalExpense') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `totalExpense` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st133 FROM @s; EXECUTE st133; DEALLOCATE PREPARE st133;

-- RentedMillSettlement.netProfit
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'netProfit') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `netProfit` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st134 FROM @s; EXECUTE st134; DEALLOCATE PREPARE st134;

-- RentedMillSettlement.partner1Name
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'partner1Name') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `partner1Name` VARCHAR(191) NOT NULL DEFAULT ''নাহিদ হাসান''', 'SELECT 1'));
PREPARE st135 FROM @s; EXECUTE st135; DEALLOCATE PREPARE st135;

-- RentedMillSettlement.partner1Share
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'partner1Share') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `partner1Share` DOUBLE NOT NULL DEFAULT 50.0', 'SELECT 1'));
PREPARE st136 FROM @s; EXECUTE st136; DEALLOCATE PREPARE st136;

-- RentedMillSettlement.partner1Amount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'partner1Amount') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `partner1Amount` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st137 FROM @s; EXECUTE st137; DEALLOCATE PREPARE st137;

-- RentedMillSettlement.partner2Name
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'partner2Name') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `partner2Name` VARCHAR(191) NOT NULL DEFAULT ''পার্টনার''', 'SELECT 1'));
PREPARE st138 FROM @s; EXECUTE st138; DEALLOCATE PREPARE st138;

-- RentedMillSettlement.partner2Share
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'partner2Share') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `partner2Share` DOUBLE NOT NULL DEFAULT 50.0', 'SELECT 1'));
PREPARE st139 FROM @s; EXECUTE st139; DEALLOCATE PREPARE st139;

-- RentedMillSettlement.partner2Amount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'partner2Amount') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `partner2Amount` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st140 FROM @s; EXECUTE st140; DEALLOCATE PREPARE st140;

-- RentedMillSettlement.status
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'status') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT ''SETTLED''', 'SELECT 1'));
PREPARE st141 FROM @s; EXECUTE st141; DEALLOCATE PREPARE st141;

-- RentedMillSettlement.notes
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'notes') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `notes` TEXT NULL', 'SELECT 1'));
PREPARE st142 FROM @s; EXECUTE st142; DEALLOCATE PREPARE st142;

-- RentedMillSettlement.settledByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'settledByName') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `settledByName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st143 FROM @s; EXECUTE st143; DEALLOCATE PREPARE st143;

-- RentedMillSettlement.settledByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'settledByUserId') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `settledByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st144 FROM @s; EXECUTE st144; DEALLOCATE PREPARE st144;

-- RentedMillSettlement.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st145 FROM @s; EXECUTE st145; DEALLOCATE PREPARE st145;

-- RentedMillSettlement.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillSettlement` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st146 FROM @s; EXECUTE st146; DEALLOCATE PREPARE st146;

-- RentedMillBankAccount.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st147 FROM @s; EXECUTE st147; DEALLOCATE PREPARE st147;

-- RentedMillBankAccount.bankName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'bankName') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `bankName` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st148 FROM @s; EXECUTE st148; DEALLOCATE PREPARE st148;

-- RentedMillBankAccount.accountName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'accountName') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `accountName` TEXT NULL', 'SELECT 1'));
PREPARE st149 FROM @s; EXECUTE st149; DEALLOCATE PREPARE st149;

-- RentedMillBankAccount.accountNumber
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'accountNumber') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `accountNumber` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st150 FROM @s; EXECUTE st150; DEALLOCATE PREPARE st150;

-- RentedMillBankAccount.branchName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'branchName') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `branchName` TEXT NULL', 'SELECT 1'));
PREPARE st151 FROM @s; EXECUTE st151; DEALLOCATE PREPARE st151;

-- RentedMillBankAccount.openingBalance
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'openingBalance') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `openingBalance` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st152 FROM @s; EXECUTE st152; DEALLOCATE PREPARE st152;

-- RentedMillBankAccount.currentBalance
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'currentBalance') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `currentBalance` DOUBLE NOT NULL DEFAULT 0', 'SELECT 1'));
PREPARE st153 FROM @s; EXECUTE st153; DEALLOCATE PREPARE st153;

-- RentedMillBankAccount.isActive
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'isActive') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `isActive` BOOLEAN NOT NULL DEFAULT true', 'SELECT 1'));
PREPARE st154 FROM @s; EXECUTE st154; DEALLOCATE PREPARE st154;

-- RentedMillBankAccount.notes
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'notes') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `notes` TEXT NULL', 'SELECT 1'));
PREPARE st155 FROM @s; EXECUTE st155; DEALLOCATE PREPARE st155;

-- RentedMillBankAccount.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st156 FROM @s; EXECUTE st156; DEALLOCATE PREPARE st156;

-- RentedMillBankAccount.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st157 FROM @s; EXECUTE st157; DEALLOCATE PREPARE st157;

-- RentedMillFundTransaction.id
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'id') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `id` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st158 FROM @s; EXECUTE st158; DEALLOCATE PREPARE st158;

-- RentedMillFundTransaction.transactionNo
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'transactionNo') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `transactionNo` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st159 FROM @s; EXECUTE st159; DEALLOCATE PREPARE st159;

-- RentedMillFundTransaction.date
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'date') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st160 FROM @s; EXECUTE st160; DEALLOCATE PREPARE st160;

-- RentedMillFundTransaction.partyType
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'partyType') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `partyType` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st161 FROM @s; EXECUTE st161; DEALLOCATE PREPARE st161;

-- RentedMillFundTransaction.partnerName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'partnerName') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `partnerName` TEXT NULL', 'SELECT 1'));
PREPARE st162 FROM @s; EXECUTE st162; DEALLOCATE PREPARE st162;

-- RentedMillFundTransaction.transactionType
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'transactionType') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `transactionType` VARCHAR(191) NOT NULL', 'SELECT 1'));
PREPARE st163 FROM @s; EXECUTE st163; DEALLOCATE PREPARE st163;

-- RentedMillFundTransaction.medium
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'medium') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `medium` VARCHAR(191) NOT NULL DEFAULT ''CASH''', 'SELECT 1'));
PREPARE st164 FROM @s; EXECUTE st164; DEALLOCATE PREPARE st164;

-- RentedMillFundTransaction.bankAccountId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'bankAccountId') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `bankAccountId` VARCHAR(191) NULL', 'SELECT 1'));
PREPARE st165 FROM @s; EXECUTE st165; DEALLOCATE PREPARE st165;

-- RentedMillFundTransaction.amount
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'amount') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `amount` DOUBLE NOT NULL', 'SELECT 1'));
PREPARE st166 FROM @s; EXECUTE st166; DEALLOCATE PREPARE st166;

-- RentedMillFundTransaction.reference
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'reference') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `reference` TEXT NULL', 'SELECT 1'));
PREPARE st167 FROM @s; EXECUTE st167; DEALLOCATE PREPARE st167;

-- RentedMillFundTransaction.status
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'status') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT ''PENDING''', 'SELECT 1'));
PREPARE st168 FROM @s; EXECUTE st168; DEALLOCATE PREPARE st168;

-- RentedMillFundTransaction.rejectedReason
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'rejectedReason') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `rejectedReason` TEXT NULL', 'SELECT 1'));
PREPARE st169 FROM @s; EXECUTE st169; DEALLOCATE PREPARE st169;

-- RentedMillFundTransaction.createdByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'createdByName') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `createdByName` TEXT NOT NULL', 'SELECT 1'));
PREPARE st170 FROM @s; EXECUTE st170; DEALLOCATE PREPARE st170;

-- RentedMillFundTransaction.createdByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'createdByUserId') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `createdByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st171 FROM @s; EXECUTE st171; DEALLOCATE PREPARE st171;

-- RentedMillFundTransaction.approvedByName
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'approvedByName') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `approvedByName` TEXT NULL', 'SELECT 1'));
PREPARE st172 FROM @s; EXECUTE st172; DEALLOCATE PREPARE st172;

-- RentedMillFundTransaction.approvedByUserId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'approvedByUserId') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `approvedByUserId` TEXT NULL', 'SELECT 1'));
PREPARE st173 FROM @s; EXECUTE st173; DEALLOCATE PREPARE st173;

-- RentedMillFundTransaction.approvedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'approvedAt') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `approvedAt` DATETIME(3) NULL', 'SELECT 1'));
PREPARE st174 FROM @s; EXECUTE st174; DEALLOCATE PREPARE st174;

-- RentedMillFundTransaction.settlementId
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'settlementId') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `settlementId` VARCHAR(191) NULL', 'SELECT 1'));
PREPARE st175 FROM @s; EXECUTE st175; DEALLOCATE PREPARE st175;

-- RentedMillFundTransaction.createdAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'createdAt') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)', 'SELECT 1'));
PREPARE st176 FROM @s; EXECUTE st176; DEALLOCATE PREPARE st176;

-- RentedMillFundTransaction.updatedAt
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND COLUMN_NAME = 'updatedAt') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD COLUMN `updatedAt` DATETIME(3) NOT NULL', 'SELECT 1'));
PREPARE st177 FROM @s; EXECUTE st177; DEALLOCATE PREPARE st177;

-- 3) Indexes (added only if missing)

-- RentedMillParty: RentedMillParty_name_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillParty' AND INDEX_NAME = 'RentedMillParty_name_idx') = 0, 'ALTER TABLE `RentedMillParty` ADD INDEX `RentedMillParty_name_idx`(`name`)', 'SELECT 1'));
PREPARE st178 FROM @s; EXECUTE st178; DEALLOCATE PREPARE st178;

-- RentedMillBill: RentedMillBill_billNo_key
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND INDEX_NAME = 'RentedMillBill_billNo_key') = 0, 'ALTER TABLE `RentedMillBill` ADD UNIQUE INDEX `RentedMillBill_billNo_key`(`billNo`)', 'SELECT 1'));
PREPARE st179 FROM @s; EXECUTE st179; DEALLOCATE PREPARE st179;

-- RentedMillBill: RentedMillBill_partyId_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND INDEX_NAME = 'RentedMillBill_partyId_idx') = 0, 'ALTER TABLE `RentedMillBill` ADD INDEX `RentedMillBill_partyId_idx`(`partyId`)', 'SELECT 1'));
PREPARE st180 FROM @s; EXECUTE st180; DEALLOCATE PREPARE st180;

-- RentedMillBill: RentedMillBill_date_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND INDEX_NAME = 'RentedMillBill_date_idx') = 0, 'ALTER TABLE `RentedMillBill` ADD INDEX `RentedMillBill_date_idx`(`date`)', 'SELECT 1'));
PREPARE st181 FROM @s; EXECUTE st181; DEALLOCATE PREPARE st181;

-- RentedMillBill: RentedMillBill_status_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND INDEX_NAME = 'RentedMillBill_status_idx') = 0, 'ALTER TABLE `RentedMillBill` ADD INDEX `RentedMillBill_status_idx`(`status`)', 'SELECT 1'));
PREPARE st182 FROM @s; EXECUTE st182; DEALLOCATE PREPARE st182;

-- RentedMillBill: RentedMillBill_isSettled_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND INDEX_NAME = 'RentedMillBill_isSettled_idx') = 0, 'ALTER TABLE `RentedMillBill` ADD INDEX `RentedMillBill_isSettled_idx`(`isSettled`)', 'SELECT 1'));
PREPARE st183 FROM @s; EXECUTE st183; DEALLOCATE PREPARE st183;

-- RentedMillByproductSale: RentedMillByproductSale_invoiceNo_key
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND INDEX_NAME = 'RentedMillByproductSale_invoiceNo_key') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD UNIQUE INDEX `RentedMillByproductSale_invoiceNo_key`(`invoiceNo`)', 'SELECT 1'));
PREPARE st184 FROM @s; EXECUTE st184; DEALLOCATE PREPARE st184;

-- RentedMillByproductSale: RentedMillByproductSale_productType_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND INDEX_NAME = 'RentedMillByproductSale_productType_idx') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD INDEX `RentedMillByproductSale_productType_idx`(`productType`)', 'SELECT 1'));
PREPARE st185 FROM @s; EXECUTE st185; DEALLOCATE PREPARE st185;

-- RentedMillByproductSale: RentedMillByproductSale_date_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND INDEX_NAME = 'RentedMillByproductSale_date_idx') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD INDEX `RentedMillByproductSale_date_idx`(`date`)', 'SELECT 1'));
PREPARE st186 FROM @s; EXECUTE st186; DEALLOCATE PREPARE st186;

-- RentedMillByproductSale: RentedMillByproductSale_status_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND INDEX_NAME = 'RentedMillByproductSale_status_idx') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD INDEX `RentedMillByproductSale_status_idx`(`status`)', 'SELECT 1'));
PREPARE st187 FROM @s; EXECUTE st187; DEALLOCATE PREPARE st187;

-- RentedMillByproductSale: RentedMillByproductSale_isSettled_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND INDEX_NAME = 'RentedMillByproductSale_isSettled_idx') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD INDEX `RentedMillByproductSale_isSettled_idx`(`isSettled`)', 'SELECT 1'));
PREPARE st188 FROM @s; EXECUTE st188; DEALLOCATE PREPARE st188;

-- RentedMillExpense: RentedMillExpense_expenseNo_key
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND INDEX_NAME = 'RentedMillExpense_expenseNo_key') = 0, 'ALTER TABLE `RentedMillExpense` ADD UNIQUE INDEX `RentedMillExpense_expenseNo_key`(`expenseNo`)', 'SELECT 1'));
PREPARE st189 FROM @s; EXECUTE st189; DEALLOCATE PREPARE st189;

-- RentedMillExpense: RentedMillExpense_category_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND INDEX_NAME = 'RentedMillExpense_category_idx') = 0, 'ALTER TABLE `RentedMillExpense` ADD INDEX `RentedMillExpense_category_idx`(`category`)', 'SELECT 1'));
PREPARE st190 FROM @s; EXECUTE st190; DEALLOCATE PREPARE st190;

-- RentedMillExpense: RentedMillExpense_date_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND INDEX_NAME = 'RentedMillExpense_date_idx') = 0, 'ALTER TABLE `RentedMillExpense` ADD INDEX `RentedMillExpense_date_idx`(`date`)', 'SELECT 1'));
PREPARE st191 FROM @s; EXECUTE st191; DEALLOCATE PREPARE st191;

-- RentedMillExpense: RentedMillExpense_status_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND INDEX_NAME = 'RentedMillExpense_status_idx') = 0, 'ALTER TABLE `RentedMillExpense` ADD INDEX `RentedMillExpense_status_idx`(`status`)', 'SELECT 1'));
PREPARE st192 FROM @s; EXECUTE st192; DEALLOCATE PREPARE st192;

-- RentedMillExpense: RentedMillExpense_isSettled_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND INDEX_NAME = 'RentedMillExpense_isSettled_idx') = 0, 'ALTER TABLE `RentedMillExpense` ADD INDEX `RentedMillExpense_isSettled_idx`(`isSettled`)', 'SELECT 1'));
PREPARE st193 FROM @s; EXECUTE st193; DEALLOCATE PREPARE st193;

-- RentedMillPayment: RentedMillPayment_receiptNo_key
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND INDEX_NAME = 'RentedMillPayment_receiptNo_key') = 0, 'ALTER TABLE `RentedMillPayment` ADD UNIQUE INDEX `RentedMillPayment_receiptNo_key`(`receiptNo`)', 'SELECT 1'));
PREPARE st194 FROM @s; EXECUTE st194; DEALLOCATE PREPARE st194;

-- RentedMillPayment: RentedMillPayment_partyId_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND INDEX_NAME = 'RentedMillPayment_partyId_idx') = 0, 'ALTER TABLE `RentedMillPayment` ADD INDEX `RentedMillPayment_partyId_idx`(`partyId`)', 'SELECT 1'));
PREPARE st195 FROM @s; EXECUTE st195; DEALLOCATE PREPARE st195;

-- RentedMillPayment: RentedMillPayment_date_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND INDEX_NAME = 'RentedMillPayment_date_idx') = 0, 'ALTER TABLE `RentedMillPayment` ADD INDEX `RentedMillPayment_date_idx`(`date`)', 'SELECT 1'));
PREPARE st196 FROM @s; EXECUTE st196; DEALLOCATE PREPARE st196;

-- RentedMillPayment: RentedMillPayment_status_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND INDEX_NAME = 'RentedMillPayment_status_idx') = 0, 'ALTER TABLE `RentedMillPayment` ADD INDEX `RentedMillPayment_status_idx`(`status`)', 'SELECT 1'));
PREPARE st197 FROM @s; EXECUTE st197; DEALLOCATE PREPARE st197;

-- RentedMillPaddyReceipt: RentedMillPaddyReceipt_receiptNo_key
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND INDEX_NAME = 'RentedMillPaddyReceipt_receiptNo_key') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD UNIQUE INDEX `RentedMillPaddyReceipt_receiptNo_key`(`receiptNo`)', 'SELECT 1'));
PREPARE st198 FROM @s; EXECUTE st198; DEALLOCATE PREPARE st198;

-- RentedMillPaddyReceipt: RentedMillPaddyReceipt_partyId_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND INDEX_NAME = 'RentedMillPaddyReceipt_partyId_idx') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD INDEX `RentedMillPaddyReceipt_partyId_idx`(`partyId`)', 'SELECT 1'));
PREPARE st199 FROM @s; EXECUTE st199; DEALLOCATE PREPARE st199;

-- RentedMillPaddyReceipt: RentedMillPaddyReceipt_date_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND INDEX_NAME = 'RentedMillPaddyReceipt_date_idx') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD INDEX `RentedMillPaddyReceipt_date_idx`(`date`)', 'SELECT 1'));
PREPARE st200 FROM @s; EXECUTE st200; DEALLOCATE PREPARE st200;

-- RentedMillPaddyReceipt: RentedMillPaddyReceipt_status_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND INDEX_NAME = 'RentedMillPaddyReceipt_status_idx') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD INDEX `RentedMillPaddyReceipt_status_idx`(`status`)', 'SELECT 1'));
PREPARE st201 FROM @s; EXECUTE st201; DEALLOCATE PREPARE st201;

-- RentedMillPaddyReceipt: RentedMillPaddyReceipt_isSettled_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND INDEX_NAME = 'RentedMillPaddyReceipt_isSettled_idx') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD INDEX `RentedMillPaddyReceipt_isSettled_idx`(`isSettled`)', 'SELECT 1'));
PREPARE st202 FROM @s; EXECUTE st202; DEALLOCATE PREPARE st202;

-- RentedMillDryerMilling: RentedMillDryerMilling_entryNo_key
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND INDEX_NAME = 'RentedMillDryerMilling_entryNo_key') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD UNIQUE INDEX `RentedMillDryerMilling_entryNo_key`(`entryNo`)', 'SELECT 1'));
PREPARE st203 FROM @s; EXECUTE st203; DEALLOCATE PREPARE st203;

-- RentedMillDryerMilling: RentedMillDryerMilling_partyId_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND INDEX_NAME = 'RentedMillDryerMilling_partyId_idx') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD INDEX `RentedMillDryerMilling_partyId_idx`(`partyId`)', 'SELECT 1'));
PREPARE st204 FROM @s; EXECUTE st204; DEALLOCATE PREPARE st204;

-- RentedMillDryerMilling: RentedMillDryerMilling_date_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND INDEX_NAME = 'RentedMillDryerMilling_date_idx') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD INDEX `RentedMillDryerMilling_date_idx`(`date`)', 'SELECT 1'));
PREPARE st205 FROM @s; EXECUTE st205; DEALLOCATE PREPARE st205;

-- RentedMillDryerMilling: RentedMillDryerMilling_status_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND INDEX_NAME = 'RentedMillDryerMilling_status_idx') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD INDEX `RentedMillDryerMilling_status_idx`(`status`)', 'SELECT 1'));
PREPARE st206 FROM @s; EXECUTE st206; DEALLOCATE PREPARE st206;

-- RentedMillSettlement: RentedMillSettlement_settlementNo_key
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND INDEX_NAME = 'RentedMillSettlement_settlementNo_key') = 0, 'ALTER TABLE `RentedMillSettlement` ADD UNIQUE INDEX `RentedMillSettlement_settlementNo_key`(`settlementNo`)', 'SELECT 1'));
PREPARE st207 FROM @s; EXECUTE st207; DEALLOCATE PREPARE st207;

-- RentedMillSettlement: RentedMillSettlement_fromDate_toDate_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND INDEX_NAME = 'RentedMillSettlement_fromDate_toDate_idx') = 0, 'ALTER TABLE `RentedMillSettlement` ADD INDEX `RentedMillSettlement_fromDate_toDate_idx`(`fromDate`, `toDate`)', 'SELECT 1'));
PREPARE st208 FROM @s; EXECUTE st208; DEALLOCATE PREPARE st208;

-- RentedMillSettlement: RentedMillSettlement_createdAt_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillSettlement' AND INDEX_NAME = 'RentedMillSettlement_createdAt_idx') = 0, 'ALTER TABLE `RentedMillSettlement` ADD INDEX `RentedMillSettlement_createdAt_idx`(`createdAt`)', 'SELECT 1'));
PREPARE st209 FROM @s; EXECUTE st209; DEALLOCATE PREPARE st209;

-- RentedMillBankAccount: RentedMillBankAccount_bankName_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND INDEX_NAME = 'RentedMillBankAccount_bankName_idx') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD INDEX `RentedMillBankAccount_bankName_idx`(`bankName`)', 'SELECT 1'));
PREPARE st210 FROM @s; EXECUTE st210; DEALLOCATE PREPARE st210;

-- RentedMillBankAccount: RentedMillBankAccount_accountNumber_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBankAccount' AND INDEX_NAME = 'RentedMillBankAccount_accountNumber_idx') = 0, 'ALTER TABLE `RentedMillBankAccount` ADD INDEX `RentedMillBankAccount_accountNumber_idx`(`accountNumber`)', 'SELECT 1'));
PREPARE st211 FROM @s; EXECUTE st211; DEALLOCATE PREPARE st211;

-- RentedMillFundTransaction: RentedMillFundTransaction_transactionNo_key
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND INDEX_NAME = 'RentedMillFundTransaction_transactionNo_key') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD UNIQUE INDEX `RentedMillFundTransaction_transactionNo_key`(`transactionNo`)', 'SELECT 1'));
PREPARE st212 FROM @s; EXECUTE st212; DEALLOCATE PREPARE st212;

-- RentedMillFundTransaction: RentedMillFundTransaction_partyType_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND INDEX_NAME = 'RentedMillFundTransaction_partyType_idx') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD INDEX `RentedMillFundTransaction_partyType_idx`(`partyType`)', 'SELECT 1'));
PREPARE st213 FROM @s; EXECUTE st213; DEALLOCATE PREPARE st213;

-- RentedMillFundTransaction: RentedMillFundTransaction_transactionType_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND INDEX_NAME = 'RentedMillFundTransaction_transactionType_idx') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD INDEX `RentedMillFundTransaction_transactionType_idx`(`transactionType`)', 'SELECT 1'));
PREPARE st214 FROM @s; EXECUTE st214; DEALLOCATE PREPARE st214;

-- RentedMillFundTransaction: RentedMillFundTransaction_medium_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND INDEX_NAME = 'RentedMillFundTransaction_medium_idx') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD INDEX `RentedMillFundTransaction_medium_idx`(`medium`)', 'SELECT 1'));
PREPARE st215 FROM @s; EXECUTE st215; DEALLOCATE PREPARE st215;

-- RentedMillFundTransaction: RentedMillFundTransaction_date_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND INDEX_NAME = 'RentedMillFundTransaction_date_idx') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD INDEX `RentedMillFundTransaction_date_idx`(`date`)', 'SELECT 1'));
PREPARE st216 FROM @s; EXECUTE st216; DEALLOCATE PREPARE st216;

-- RentedMillFundTransaction: RentedMillFundTransaction_status_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND INDEX_NAME = 'RentedMillFundTransaction_status_idx') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD INDEX `RentedMillFundTransaction_status_idx`(`status`)', 'SELECT 1'));
PREPARE st217 FROM @s; EXECUTE st217; DEALLOCATE PREPARE st217;

-- RentedMillFundTransaction: RentedMillFundTransaction_bankAccountId_idx
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND INDEX_NAME = 'RentedMillFundTransaction_bankAccountId_idx') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD INDEX `RentedMillFundTransaction_bankAccountId_idx`(`bankAccountId`)', 'SELECT 1'));
PREPARE st218 FROM @s; EXECUTE st218; DEALLOCATE PREPARE st218;

-- 4) Foreign keys (added only if missing)

-- RentedMillBill: RentedMillBill_partyId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND CONSTRAINT_NAME = 'RentedMillBill_partyId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillBill` ADD CONSTRAINT `RentedMillBill_partyId_fkey` FOREIGN KEY (`partyId`) REFERENCES `RentedMillParty`(`id`) ON DELETE CASCADE ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st219 FROM @s; EXECUTE st219; DEALLOCATE PREPARE st219;

-- RentedMillBill: RentedMillBill_settlementId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillBill' AND CONSTRAINT_NAME = 'RentedMillBill_settlementId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillBill` ADD CONSTRAINT `RentedMillBill_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `RentedMillSettlement`(`id`) ON DELETE SET NULL ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st220 FROM @s; EXECUTE st220; DEALLOCATE PREPARE st220;

-- RentedMillByproductSale: RentedMillByproductSale_settlementId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillByproductSale' AND CONSTRAINT_NAME = 'RentedMillByproductSale_settlementId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillByproductSale` ADD CONSTRAINT `RentedMillByproductSale_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `RentedMillSettlement`(`id`) ON DELETE SET NULL ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st221 FROM @s; EXECUTE st221; DEALLOCATE PREPARE st221;

-- RentedMillExpense: RentedMillExpense_settlementId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillExpense' AND CONSTRAINT_NAME = 'RentedMillExpense_settlementId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillExpense` ADD CONSTRAINT `RentedMillExpense_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `RentedMillSettlement`(`id`) ON DELETE SET NULL ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st222 FROM @s; EXECUTE st222; DEALLOCATE PREPARE st222;

-- RentedMillPayment: RentedMillPayment_partyId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPayment' AND CONSTRAINT_NAME = 'RentedMillPayment_partyId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillPayment` ADD CONSTRAINT `RentedMillPayment_partyId_fkey` FOREIGN KEY (`partyId`) REFERENCES `RentedMillParty`(`id`) ON DELETE CASCADE ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st223 FROM @s; EXECUTE st223; DEALLOCATE PREPARE st223;

-- RentedMillPaddyReceipt: RentedMillPaddyReceipt_partyId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND CONSTRAINT_NAME = 'RentedMillPaddyReceipt_partyId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD CONSTRAINT `RentedMillPaddyReceipt_partyId_fkey` FOREIGN KEY (`partyId`) REFERENCES `RentedMillParty`(`id`) ON DELETE CASCADE ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st224 FROM @s; EXECUTE st224; DEALLOCATE PREPARE st224;

-- RentedMillPaddyReceipt: RentedMillPaddyReceipt_settlementId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillPaddyReceipt' AND CONSTRAINT_NAME = 'RentedMillPaddyReceipt_settlementId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillPaddyReceipt` ADD CONSTRAINT `RentedMillPaddyReceipt_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `RentedMillSettlement`(`id`) ON DELETE SET NULL ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st225 FROM @s; EXECUTE st225; DEALLOCATE PREPARE st225;

-- RentedMillDryerMilling: RentedMillDryerMilling_partyId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillDryerMilling' AND CONSTRAINT_NAME = 'RentedMillDryerMilling_partyId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillDryerMilling` ADD CONSTRAINT `RentedMillDryerMilling_partyId_fkey` FOREIGN KEY (`partyId`) REFERENCES `RentedMillParty`(`id`) ON DELETE CASCADE ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st226 FROM @s; EXECUTE st226; DEALLOCATE PREPARE st226;

-- RentedMillFundTransaction: RentedMillFundTransaction_bankAccountId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND CONSTRAINT_NAME = 'RentedMillFundTransaction_bankAccountId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD CONSTRAINT `RentedMillFundTransaction_bankAccountId_fkey` FOREIGN KEY (`bankAccountId`) REFERENCES `RentedMillBankAccount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st227 FROM @s; EXECUTE st227; DEALLOCATE PREPARE st227;

-- RentedMillFundTransaction: RentedMillFundTransaction_settlementId_fkey
SET @s = (SELECT IF((SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'RentedMillFundTransaction' AND CONSTRAINT_NAME = 'RentedMillFundTransaction_settlementId_fkey' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0, 'ALTER TABLE `RentedMillFundTransaction` ADD CONSTRAINT `RentedMillFundTransaction_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `RentedMillSettlement`(`id`) ON DELETE SET NULL ON UPDATE CASCADE', 'SELECT 1'));
PREPARE st228 FROM @s; EXECUTE st228; DEALLOCATE PREPARE st228;

SELECT COUNT(*) AS rented_mill_tables FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'RentedMill%';
