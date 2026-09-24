-- Phase 8: Review + Return + Refund (ADDITIVE ONLY)

-- Add REFUND to FinancialTxnType enum (MySQL requires full enum replacement)
ALTER TABLE `financial_transactions`
  MODIFY COLUMN `type` ENUM(
    'PAYMENT_RECEIVED','PLATFORM_FEE','SELLER_SETTLEMENT',
    'DISCOUNT_SELLER','DISCOUNT_ADMIN','SHIPPING_FEE','SHIPPING_SUBSIDY',
    'REFUND'
  ) NOT NULL;

-- ── New tables ────────────────────────────────────────────────────────

CREATE TABLE `reviews` (
  `id` VARCHAR(50) NOT NULL,
  `userId` VARCHAR(50) NOT NULL,
  `productId` VARCHAR(50) NOT NULL,
  `orderId` VARCHAR(50) NOT NULL,
  `orderItemId` VARCHAR(50) NOT NULL,
  `rating` TINYINT NOT NULL,
  `content` TEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `reviews_orderItemId_key`(`orderItemId`),
  UNIQUE KEY `reviews_userId_orderId_productId_key`(`userId`, `orderId`, `productId`),
  KEY `reviews_productId_idx`(`productId`),
  KEY `reviews_userId_idx`(`userId`),
  CONSTRAINT `reviews_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `reviews_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `reviews_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `reviews_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `order_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `returns` (
  `id` VARCHAR(50) NOT NULL,
  `userId` VARCHAR(50) NOT NULL,
  `orderId` VARCHAR(50) NOT NULL,
  `shopId` VARCHAR(50) NOT NULL,
  `reason` VARCHAR(500) NOT NULL,
  `status` ENUM('REQUESTED','APPROVED','REJECTED','CANCELLED','RECEIVED','REFUNDING','COMPLETED') NOT NULL DEFAULT 'REQUESTED',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `returns_userId_status_idx`(`userId`, `status`),
  KEY `returns_shopId_status_idx`(`shopId`, `status`),
  KEY `returns_orderId_idx`(`orderId`),
  CONSTRAINT `returns_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `returns_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `returns_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `return_items` (
  `id` VARCHAR(50) NOT NULL,
  `returnId` VARCHAR(50) NOT NULL,
  `orderItemId` VARCHAR(50) NOT NULL,
  `quantity` INTEGER NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `return_items_returnId_orderItemId_key`(`returnId`, `orderItemId`),
  KEY `return_items_returnId_idx`(`returnId`),
  CONSTRAINT `return_items_returnId_fkey` FOREIGN KEY (`returnId`) REFERENCES `returns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `return_items_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `order_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `return_status_history` (
  `id` VARCHAR(50) NOT NULL,
  `returnId` VARCHAR(50) NOT NULL,
  `fromStatus` ENUM('REQUESTED','APPROVED','REJECTED','CANCELLED','RECEIVED','REFUNDING','COMPLETED') NULL,
  `toStatus` ENUM('REQUESTED','APPROVED','REJECTED','CANCELLED','RECEIVED','REFUNDING','COMPLETED') NOT NULL,
  `changedByUserId` VARCHAR(50) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `return_status_history_returnId_idx`(`returnId`),
  CONSTRAINT `return_status_history_returnId_fkey` FOREIGN KEY (`returnId`) REFERENCES `returns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `refunds` (
  `id` VARCHAR(50) NOT NULL,
  `returnId` VARCHAR(50) NOT NULL,
  `orderId` VARCHAR(50) NOT NULL,
  `paymentId` VARCHAR(50) NOT NULL,
  `amount` DECIMAL(12, 2) NOT NULL,
  `status` ENUM('PENDING','PROCESSING','COMPLETED','FAILED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  `reason` VARCHAR(500) NULL,
  `processedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `refunds_returnId_key`(`returnId`),
  KEY `refunds_orderId_idx`(`orderId`),
  KEY `refunds_paymentId_idx`(`paymentId`),
  KEY `refunds_status_idx`(`status`),
  CONSTRAINT `refunds_returnId_fkey` FOREIGN KEY (`returnId`) REFERENCES `returns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `refunds_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `refunds_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
