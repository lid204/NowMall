-- Phase 3: Livestream violation reports and notification center (ADDITIVE ONLY)

CREATE TABLE `livestream_reports` (
  `id` VARCHAR(50) NOT NULL,
  `livestreamId` VARCHAR(50) NOT NULL,
  `reporterId` VARCHAR(50) NOT NULL,
  `reason` VARCHAR(50) NOT NULL,
  `description` VARCHAR(1000) NULL,
  `status` ENUM('PENDING','RESOLVED','DISMISSED') NOT NULL DEFAULT 'PENDING',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  KEY `livestream_reports_status_createdAt_idx`(`status`, `createdAt`),
  KEY `livestream_reports_livestreamId_idx`(`livestreamId`),
  KEY `livestream_reports_reporterId_idx`(`reporterId`),
  KEY `livestream_reports_livestreamId_fkey`(`livestreamId`),
  KEY `livestream_reports_reporterId_fkey`(`reporterId`),
  CONSTRAINT `livestream_reports_livestreamId_fkey` FOREIGN KEY (`livestreamId`) REFERENCES `livestreams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `livestream_reports_reporterId_fkey` FOREIGN KEY (`reporterId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `notifications` (
  `id` VARCHAR(50) NOT NULL,
  `userId` VARCHAR(50) NULL,
  `type` ENUM('ORDER','PROMO','SYSTEM') NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `message` VARCHAR(1000) NOT NULL,
  `link` VARCHAR(500) NOT NULL,
  `isRead` BOOLEAN NOT NULL DEFAULT false,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  KEY `notifications_userId_isRead_createdAt_idx`(`userId`, `isRead`, `createdAt`),
  KEY `notifications_type_createdAt_idx`(`type`, `createdAt`),
  KEY `notifications_userId_fkey`(`userId`),
  CONSTRAINT `notifications_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `notification_reads` (
  `id` VARCHAR(50) NOT NULL,
  `notificationId` VARCHAR(50) NOT NULL,
  `userId` VARCHAR(50) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  UNIQUE KEY `notification_reads_notificationId_userId_key`(`notificationId`, `userId`),
  KEY `notification_reads_userId_createdAt_idx`(`userId`, `createdAt`),
  KEY `notification_reads_notificationId_fkey`(`notificationId`),
  KEY `notification_reads_userId_fkey`(`userId`),
  CONSTRAINT `notification_reads_notificationId_fkey` FOREIGN KEY (`notificationId`) REFERENCES `notifications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `notification_reads_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
