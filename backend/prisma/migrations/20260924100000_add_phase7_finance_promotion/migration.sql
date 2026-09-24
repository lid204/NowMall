-- Phase 7: Admin Dashboard + Finance + Promotion/Discount Foundation

-- Add nullable finance snapshot columns to orders
ALTER TABLE `orders` ADD COLUMN `productAmount` DECIMAL(12,2) NULL;
ALTER TABLE `orders` ADD COLUMN `sellerDiscountAmount` DECIMAL(12,2) NULL;
ALTER TABLE `orders` ADD COLUMN `adminDiscountAmount` DECIMAL(12,2) NULL;
ALTER TABLE `orders` ADD COLUMN `shippingFee` DECIMAL(12,2) NULL;
ALTER TABLE `orders` ADD COLUMN `shippingDiscountAmount` DECIMAL(12,2) NULL;
ALTER TABLE `orders` ADD COLUMN `customerPaidAmount` DECIMAL(12,2) NULL;
ALTER TABLE `orders` ADD COLUMN `distanceKm` DOUBLE NULL;

-- Add nullable shipping coordinates to shops
ALTER TABLE `shops` ADD COLUMN `latitude` DOUBLE NULL;
ALTER TABLE `shops` ADD COLUMN `longitude` DOUBLE NULL;

-- Promotions table
CREATE TABLE `promotions` (
  `id` VARCHAR(50) NOT NULL,
  `code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(300) NOT NULL,
  `discountType` VARCHAR(20) NOT NULL,
  `discountValue` DECIMAL(12,2) NOT NULL,
  `maxDiscount` DECIMAL(12,2) NULL,
  `minOrderAmount` DECIMAL(12,2) NULL,
  `discountBearer` ENUM('SELLER','ADMIN') NOT NULL,
  `scope` ENUM('ALL','SHOP','PRODUCT') NOT NULL DEFAULT 'ALL',
  `shopId` VARCHAR(50) NULL,
  `status` ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  `startAt` DATETIME(3) NULL,
  `endAt` DATETIME(3) NULL,
  `usageLimit` INT NULL,
  `usageCount` INT NOT NULL DEFAULT 0,
  `perUserLimit` INT NULL,
  `isFreeship` BOOLEAN NOT NULL DEFAULT false,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `promotions_code_key` (`code`),
  INDEX `promotions_code_idx` (`code`),
  INDEX `promotions_status_idx` (`status`),
  INDEX `promotions_shopId_idx` (`shopId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Financial transactions table
CREATE TABLE `financial_transactions` (
  `id` VARCHAR(50) NOT NULL,
  `paymentId` VARCHAR(50) NOT NULL,
  `orderId` VARCHAR(50) NOT NULL,
  `type` ENUM('PAYMENT_RECEIVED','PLATFORM_FEE','SELLER_SETTLEMENT','DISCOUNT_SELLER','DISCOUNT_ADMIN','SHIPPING_FEE','SHIPPING_SUBSIDY') NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `status` ENUM('PENDING','COMPLETED','FAILED') NOT NULL DEFAULT 'COMPLETED',
  `reference` VARCHAR(100) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `financial_transactions_paymentId_orderId_type_key` (`paymentId`, `orderId`, `type`),
  INDEX `financial_transactions_paymentId_idx` (`paymentId`),
  INDEX `financial_transactions_orderId_idx` (`orderId`),
  INDEX `financial_transactions_type_idx` (`type`),
  CONSTRAINT `financial_transactions_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Platform fees table
CREATE TABLE `platform_fees` (
  `id` VARCHAR(50) NOT NULL,
  `orderId` VARCHAR(50) NOT NULL,
  `shopId` VARCHAR(50) NOT NULL,
  `feeRate` DECIMAL(5,4) NOT NULL,
  `feeAmount` DECIMAL(12,2) NOT NULL,
  `calculationBase` DECIMAL(12,2) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `platform_fees_orderId_key` (`orderId`),
  INDEX `platform_fees_shopId_idx` (`shopId`),
  CONSTRAINT `platform_fees_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Seller settlements table
CREATE TABLE `seller_settlements` (
  `id` VARCHAR(50) NOT NULL,
  `shopId` VARCHAR(50) NOT NULL,
  `orderId` VARCHAR(50) NOT NULL,
  `grossAmount` DECIMAL(12,2) NOT NULL,
  `sellerDiscount` DECIMAL(12,2) NOT NULL,
  `adminDiscount` DECIMAL(12,2) NOT NULL,
  `platformFee` DECIMAL(12,2) NOT NULL,
  `sellerAmount` DECIMAL(12,2) NOT NULL,
  `status` ENUM('PENDING','READY','SETTLED') NOT NULL DEFAULT 'PENDING',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `seller_settlements_orderId_key` (`orderId`),
  INDEX `seller_settlements_shopId_status_idx` (`shopId`, `status`),
  CONSTRAINT `seller_settlements_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `seller_settlements_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
