"use client";

import { Card, EmptyState, PageHeader } from "../../../components/ui";

export default function SellerReviewsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Đánh giá"
        description="Đánh giá của khách hàng về sản phẩm thuộc shop của bạn."
      />
      <Card className="p-0">
        <EmptyState
          title="Chức năng đang chờ API đánh giá theo shop"
          description="Hiện chưa có endpoint liệt kê đánh giá theo shop/seller. Khi backend bổ sung API (ví dụ: GET /seller/reviews hoặc /shops/:shopId/reviews cho seller), trang này sẽ hiển thị danh sách đánh giá, bộ lọc theo sao/sản phẩm và phân trang — không dùng dữ liệu giả."
          icon="⭐"
        />
      </Card>
      <p className="text-xs text-zinc-400">
        Gợi ý backend: thêm endpoint phân trang trả về các đánh giá thuộc sản phẩm của shop hiện tại (kèm product, user, rating, content).
      </p>
    </div>
  );
}
