"use client";

import { useEffect, useState, useCallback } from "react";
import { sellerApi, type Product } from "../../../lib/api";
import { errMsg, fmtDate, fmtNumber, PRODUCT_STATUS_LABELS, statusLabel } from "../../../lib/format";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LinkButton,
  LoadingState,
  PageHeader,
  Pagination,
  Skeleton,
  Table,
  TD,
  TH,
  useToast,
} from "../../../components/ui";

const LOW_STOCK = 10;

export default function SellerInventoryPage() {
  const { push } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const mine = await sellerApi.listProducts({ page, limit: 20 });
      setProducts(mine.data);
      setTotal(mine.meta.total);
      setTotalPages(mine.meta.totalPages);
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được kho hàng."));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cancelled) await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  const save = async (productId: string) => {
    const v = edits[productId];
    if (v == null || v.trim() === "") return;
    const qty = Number(v);
    if (Number.isNaN(qty) || qty < 0) {
      push("error", "Số lượng phải là số không âm.");
      return;
    }
    setSavingId(productId);
    try {
      await sellerApi.updateInventory(productId, qty);
      push("success", "Đã cập nhật tồn kho.");
      setEdits((s) => {
        const copy = { ...s };
        delete copy[productId];
        return copy;
      });
      await load();
    } catch (err: unknown) {
      push("error", errMsg(err, "Cập nhật tồn kho thất bại."));
    } finally {
      setSavingId(null);
    }
  };

  const lowCount = products.filter((p) => (p.inventory?.quantity ?? 0) <= LOW_STOCK).length;
  const totalQty = products.reduce((sum, p) => sum + (p.inventory?.quantity ?? 0), 0);
  const reservedQty = products.reduce((sum, p) => sum + (p.inventory?.reservedQuantity ?? 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kho hàng"
        description="Theo dõi và cập nhật số lượng tồn kho theo từng sản phẩm."
        actions={
          <LinkButton href="/seller/products" variant="outline" size="sm">
            Quản lý sản phẩm
          </LinkButton>
        }
      />

      {/* Summary */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-zinc-500">Tồn kho hiển thị</p>
          <p className="mt-1 text-xl font-semibold text-zinc-900 dark:text-zinc-50">{fmtNumber(totalQty)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-zinc-500">Đã giữ chỗ</p>
          <p className="mt-1 text-xl font-semibold text-zinc-900 dark:text-zinc-50">{fmtNumber(reservedQty)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-zinc-500">Sắp hết (≤{LOW_STOCK})</p>
          <p className="mt-1 text-xl font-semibold text-amber-600">{fmtNumber(lowCount)}</p>
        </Card>
      </div>

      {error != null && <ErrorState message={error} onRetry={() => void load()} />}

      {loading ? (
        <>
          <LoadingState label="Đang tải kho hàng..." />
          <Skeleton className="h-48 w-full" />
        </>
      ) : products.length === 0 && error == null ? (
        <EmptyState
          title="Chưa có sản phẩm nào trong kho"
          description="Tạo sản phẩm trước khi cập nhật số lượng tồn kho."
          icon="🏪"
          action={<LinkButton href="/seller/products">Tạo sản phẩm</LinkButton>}
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden sm:block">
            <Table>
              <thead>
                <tr>
                  <TH>Sản phẩm</TH>
                  <TH>Trạng thái</TH>
                  <TH>Tồn kho</TH>
                  <TH>Đã giữ chỗ</TH>
                  <TH>Cập nhật lần cuối</TH>
                  <TH>Thay đổi</TH>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <TD className="font-medium">{p.name}</TD>
                    <TD>
                      <Badge tone={p.status === "ACTIVE" ? "success" : p.status === "DRAFT" ? "warning" : "neutral"}>
                        {statusLabel(PRODUCT_STATUS_LABELS, p.status)}
                      </Badge>
                    </TD>
                    <TD className={(p.inventory?.quantity ?? 0) <= LOW_STOCK ? "font-semibold text-amber-600" : ""}>
                      {fmtNumber(p.inventory?.quantity ?? 0)}
                    </TD>
                    <TD>{fmtNumber(p.inventory?.reservedQuantity ?? 0)}</TD>
                    <TD>{p.inventory?.updatedAt != null ? fmtDate(p.inventory.updatedAt) : "—"}</TD>
                    <TD>
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={0}
                          aria-label={`Số lượng tồn kho của ${p.name}`}
                          value={edits[p.id] ?? String(p.inventory?.quantity ?? 0)}
                          onChange={(e) => setEdits((s) => ({ ...s, [p.id]: e.target.value }))}
                          className="w-24"
                        />
                        <Button size="sm" loading={savingId === p.id} onClick={() => void save(p.id)}>
                          Lưu
                        </Button>
                      </div>
                    </TD>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-3 sm:hidden">
            {products.map((p) => (
              <li key={p.id}>
                <Card className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 font-medium text-zinc-900 dark:text-zinc-100">{p.name}</p>
                    <Badge tone={p.status === "ACTIVE" ? "success" : p.status === "DRAFT" ? "warning" : "neutral"}>
                      {statusLabel(PRODUCT_STATUS_LABELS, p.status)}
                    </Badge>
                  </div>
                  <div className="mt-2 flex gap-4 text-sm">
                    <span className={(p.inventory?.quantity ?? 0) <= LOW_STOCK ? "text-amber-600" : "text-zinc-700 dark:text-zinc-300"}>
                      Tồn: <strong>{fmtNumber(p.inventory?.quantity ?? 0)}</strong>
                    </span>
                    <span className="text-zinc-500">Giữ chỗ: {fmtNumber(p.inventory?.reservedQuantity ?? 0)}</span>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      aria-label={`Số lượng tồn kho của ${p.name}`}
                      value={edits[p.id] ?? String(p.inventory?.quantity ?? 0)}
                      onChange={(e) => setEdits((s) => ({ ...s, [p.id]: e.target.value }))}
                      className="w-28"
                    />
                    <Button size="sm" loading={savingId === p.id} onClick={() => void save(p.id)}>
                      Lưu
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>

          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="sản phẩm" />
        </>
      )}
    </div>
  );
}
