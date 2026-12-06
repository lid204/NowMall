-- Add a role-aware audience to durable notifications (ADDITIVE ONLY).
ALTER TABLE `notifications`
  ADD COLUMN `audience` ENUM('ALL', 'BUYER_AND_SELLER') NOT NULL DEFAULT 'ALL' AFTER `type`;

-- Existing livestream promotion rows must not be exposed to ADMIN accounts.
UPDATE `notifications`
SET `audience` = 'BUYER_AND_SELLER'
WHERE `type` = 'PROMO'
  AND `link` LIKE '/livestreams/%';

CREATE INDEX `notifications_type_audience_createdAt_idx`
  ON `notifications`(`type`, `audience`, `createdAt`);
