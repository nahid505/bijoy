-- AlterTable
ALTER TABLE `Product` ADD COLUMN `isPublic` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `publicPrice` DECIMAL(14, 2) NULL,
    ADD COLUMN `publicStock` DECIMAL(14, 3) NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `StoreSetting` (
    `businessId` VARCHAR(191) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `storeName` TEXT NULL,
    `phone` TEXT NULL,
    `whatsapp` TEXT NULL,
    `bkashNumber` TEXT NULL,
    `nagadNumber` TEXT NULL,
    `intro` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `StoreSetting_enabled_idx`(`enabled`),
    PRIMARY KEY (`businessId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductImage` (
    `productId` VARCHAR(191) NOT NULL,
    `data` MEDIUMTEXT NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`productId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OnlineOrder` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `customerName` TEXT NOT NULL,
    `customerPhone` TEXT NOT NULL,
    `customerAddress` TEXT NOT NULL,
    `note` TEXT NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `paymentMethod` ENUM('COD', 'BKASH', 'NAGAD') NOT NULL DEFAULT 'COD',
    `totalAmount` DECIMAL(14, 2) NOT NULL,
    `voucherId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OnlineOrder_voucherId_key`(`voucherId`),
    INDEX `OnlineOrder_businessId_status_createdAt_idx`(`businessId`, `status`, `createdAt`),
    UNIQUE INDEX `OnlineOrder_businessId_orderNo_key`(`businessId`, `orderNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OnlineOrderItem` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `productId` TEXT NOT NULL,
    `productName` TEXT NOT NULL,
    `unitName` TEXT NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `price` DECIMAL(14, 2) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,

    INDEX `OnlineOrderItem_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StoreInquiry` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `name` TEXT NOT NULL,
    `phone` TEXT NOT NULL,
    `message` TEXT NOT NULL,
    `isRead` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StoreInquiry_businessId_isRead_createdAt_idx`(`businessId`, `isRead`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Product_businessId_isPublic_idx` ON `Product`(`businessId`, `isPublic`);

-- AddForeignKey
ALTER TABLE `StoreSetting` ADD CONSTRAINT `StoreSetting_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductImage` ADD CONSTRAINT `ProductImage_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OnlineOrder` ADD CONSTRAINT `OnlineOrder_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OnlineOrderItem` ADD CONSTRAINT `OnlineOrderItem_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `OnlineOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StoreInquiry` ADD CONSTRAINT `StoreInquiry_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

