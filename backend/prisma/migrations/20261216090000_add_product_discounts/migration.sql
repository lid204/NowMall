-- Additive product-level discounts. Existing Product.price remains the listed price.
ALTER TABLE `products`
  ADD COLUMN `discountPercent` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `discountEndsAt` DATETIME(3) NULL;
