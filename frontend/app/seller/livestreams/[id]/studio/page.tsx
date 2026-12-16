"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import {
  livestreamsApi,
  sellerApi,
  type Livestream,
  type Product,
  type ProductDiscountInput,
  type Shop,
} from "../../../../../lib/api";
import { errMsg } from "../../../../../lib/format";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../../../../../components/ui";
import { StudioShell } from "../../../../../components/studio/studio-shell";

export default function SellerStudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [livestream, setLivestream] = useState<Livestream | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [pinQuery, setPinQuery] = useState<string>("");
  const [debouncedPinQuery, setDebouncedPinQuery] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await sellerApi.getMyShop();
      const stream = await livestreamsApi.get(id);
      if (stream.type !== "SHOP" || stream.shopId !== s.id) {
        setError("Livestream này không thuộc shop của bạn.");
        setLivestream(null);
        return;
      }
      setShop(s);
      setLivestream(stream);
      setError(null);
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được phòng điều khiển."));
      setLivestream(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cancelled) await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedPinQuery(pinQuery.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [pinQuery]);

  const loadProducts = useCallback(
    (query: string) => {
      if (shop == null) return;
      let cancelled = false;
      sellerApi
        .listProducts({ search: query || undefined, limit: 50 })
        .then((r) => {
          if (!cancelled) {
            setProducts(r.data.filter((product) => product.status === "ACTIVE"));
            setProductsError(null);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setProducts([]);
            setProductsError(errMsg(err, "Không tải được danh sách sản phẩm."));
          }
        });
      return () => {
        cancelled = true;
      };
    },
    [shop],
  );

  useEffect(() => {
    if (shop == null) return undefined;
    return loadProducts(debouncedPinQuery);
  }, [shop, debouncedPinQuery, loadProducts]);

  const attach = useCallback(
    async (productId: string) => {
      if (shop == null) return;
      await livestreamsApi.sellerAttachProduct(shop.id, id, productId);
    },
    [shop, id],
  );

  const end = useCallback(async () => {
    if (shop == null) return;
    await livestreamsApi.sellerEnd(shop.id, id);
    await load();
  }, [shop, id, load]);

  const updateDiscount = useCallback(async (productId: string, input: ProductDiscountInput) => {
    const updated = await sellerApi.updateProductDiscount(productId, input);
    setProducts((previous) => previous.map((product) => (product.id === updated.id ? updated : product)));
    return updated;
  }, []);

  const clearDiscount = useCallback(async (productId: string) => {
    const updated = await sellerApi.clearProductDiscount(productId);
    setProducts((previous) => previous.map((product) => (product.id === updated.id ? updated : product)));
    return updated;
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Phòng điều khiển" description="Đang tải thông tin livestream…" />
        <LoadingState label="Đang tải phòng điều khiển..." />
      </div>
    );
  }

  if (error != null || livestream == null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Phòng điều khiển" description="Điều khiển buổi phát trực tiếp của shop." />
        <ErrorState message={error ?? "Không tìm thấy livestream."} onRetry={() => void load()} />
        <p className="text-sm">
          <Link href="/seller/livestreams" className="underline">
            Quay lại danh sách livestream
          </Link>
        </p>
      </div>
    );
  }

  if (livestream.status !== "LIVE") {
    return (
      <div className="space-y-6">
        <PageHeader title="Phòng điều khiển" description={livestream.title} />
        <EmptyState
          title={livestream.status === "SCHEDULED" ? "Livestream chưa bắt đầu" : "Livestream đã kết thúc"}
          description={
            livestream.status === "SCHEDULED"
              ? "Bắt đầu phát từ danh sách livestream để mở phòng điều khiển."
              : "Phiên phát đã kết thúc. Bạn có thể xem lại bình luận ở phòng khách."
          }
          icon={livestream.status === "SCHEDULED" ? "📅" : "⏹"}
          action={<Link href={`/livestreams/${livestream.id}`} className="underline text-sm">Mở phòng khách</Link>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Phòng điều khiển" description={livestream.title} />
      <StudioShell
        livestream={livestream}
        products={products}
        onAttach={attach}
        onEnd={end}
        onStreamStatusChange={(status) =>
          setLivestream((previous) =>
            previous == null ? previous : { ...previous, status },
          )
        }
        onQueryChange={setPinQuery}
        onUpdateDiscount={updateDiscount}
        onClearDiscount={clearDiscount}
        productsError={productsError}
        onRetryProducts={() => void loadProducts(debouncedPinQuery)}
      />
    </div>
  );
}
