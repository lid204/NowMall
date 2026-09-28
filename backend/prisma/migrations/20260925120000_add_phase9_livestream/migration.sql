-- Phase 9: Livestream realtime foundation (ADDITIVE ONLY)

-- ── New enums + tables ────────────────────────────────────────────────

CREATE TABLE `livestreams` (
  `id` VARCHAR(50) NOT NULL,
  `type` ENUM('SHOP','SUPER') NOT NULL DEFAULT 'SHOP',
  `shopId` VARCHAR(50) NULL,
  `title` VARCHAR(200) NOT NULL,
  `description` TEXT NULL,
  `status` ENUM('SCHEDULED','LIVE','ENDED') NOT NULL DEFAULT 'SCHEDULED',
  `scheduledAt` DATETIME(3) NULL,
  `startedAt` DATETIME(3) NULL,
  `endedAt` DATETIME(3) NULL,
  `createdById` VARCHAR(50) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `livestreams_shopId_status_idx`(`shopId`, `status`),
  KEY `livestreams_status_idx`(`status`),
  KEY `livestreams_type_status_idx`(`type`, `status`),
  KEY `livestreams_createdById_fkey`(`createdById`),
  CONSTRAINT `livestreams_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `livestreams_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `livestream_comments` (
  `id` VARCHAR(50) NOT NULL,
  `livestreamId` VARCHAR(50) NOT NULL,
  `userId` VARCHAR(50) NOT NULL,
  `parentId` VARCHAR(50) NULL,
  `content` VARCHAR(500) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `livestream_comments_livestreamId_createdAt_idx`(`livestreamId`, `createdAt`),
  KEY `livestream_comments_parentId_idx`(`parentId`),
  KEY `livestream_comments_livestreamId_fkey`(`livestreamId`),
  KEY `livestream_comments_userId_fkey`(`userId`),
  KEY `livestream_comments_parentId_fkey`(`parentId`),
  CONSTRAINT `livestream_comments_livestreamId_fkey` FOREIGN KEY (`livestreamId`) REFERENCES `livestreams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `livestream_comments_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `livestream_comments_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `livestream_comments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `livestream_likes` (
  `id` VARCHAR(50) NOT NULL,
  `livestreamId` VARCHAR(50) NOT NULL,
  `userId` VARCHAR(50) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `livestream_likes_livestreamId_userId_key`(`livestreamId`, `userId`),
  KEY `livestream_likes_livestreamId_idx`(`livestreamId`),
  KEY `livestream_likes_livestreamId_fkey`(`livestreamId`),
  KEY `livestream_likes_userId_fkey`(`userId`),
  CONSTRAINT `livestream_likes_livestreamId_fkey` FOREIGN KEY (`livestreamId`) REFERENCES `livestreams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `livestream_likes_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `livestream_products` (
  `id` VARCHAR(50) NOT NULL,
  `livestreamId` VARCHAR(50) NOT NULL,
  `productId` VARCHAR(50) NOT NULL,
  `isPinned` BOOLEAN NOT NULL DEFAULT false,
  `pinnedAt` DATETIME(3) NULL,
  `pinnedById` VARCHAR(50) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `livestream_products_livestreamId_productId_key`(`livestreamId`, `productId`),
  KEY `livestream_products_livestreamId_idx`(`livestreamId`),
  KEY `livestream_products_livestreamId_fkey`(`livestreamId`),
  KEY `livestream_products_productId_fkey`(`productId`),
  CONSTRAINT `livestream_products_livestreamId_fkey` FOREIGN KEY (`livestreamId`) REFERENCES `livestreams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `livestream_products_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
