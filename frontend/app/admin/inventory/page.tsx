"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import { adminApi } from "../../../lib/api";
import { errMsg } from "../../../lib/format";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Skeleton,
  Table,
  TD,
  TH,
  useToast,
} from "../../../components/ui";

export default function AdminInventoryPage() {
  const { push } = useToast();
  const [rows, setRows] = useState<{ id: string; productId: string; quantity: number; reservedQuantity: number; product?: { id: string; name: string; shop?: { id: string; name: string } } }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const load = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await adminApi.inventory();
      setRows(res as never as typeof rows);
    } catch (err: unknown) {
      setError(errMsg(err, "Không thể tải tồn kho toàn hệ thống"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void adminApi
      .inventory()
      .then((res) => {
        if (cancelled) return;
        setRows(res as never as typeof rows);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải tồn kho toàn hệ thống"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async (productId: string) => {
    const v = edits[productId];
    if (v == null || v.trim() === "") return;
    const n = Number(v);
    if (Number.isNaN(n) || n < 0 || !Number.isInteger(n)) {
      push("error", "Số lượng phải là số nguyên ≥ 0");
      return;
    }
    setSavingId(productId);
    setError(null);
    try {
      await adminApi.updateInventory(productId, n);
      push("success", "Đã cập nhật tồn kho");
      await load();
    } catch (err: unknown) {
      const m = errMsg(err, "Cập nhật tồn kho thất bại");
      setError(m);
      push("error", m);
    } finally {
      setSavingId(null);
    }
  };

  const filtered = rows.filter((r) => {
    if (q.trim() === "") return true;
    const hay = `${r.product?.name ?? r.productId} ${r.product?.shop?.name ?? ""}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Kho hàng toàn hệ thống"
        description="Xem và điều chỉnh tồn kho cho mọi sản phẩm thuộc mọi shop."
      />

      <Card className="p-4">
        <div className="max-w-sm">
          <Input
            label="Tìm sản phẩm / shop"
            placeholder="Nhập tên sản phẩm hoặc shop..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {rows.length > 0 && (
          <p className="mt-2 text-xs text-zinc-500">
            {filtered.length} / {rows.length} dòng tồn kho · tồn kho = số lượng thực tế, reserved = đang giữ cho đơn chưa hoàn tất.
          </p>
        )}
      </Card>

      {error != null && <Alert tone="error" onClose={() => setError(null)}>{error}</Alert>}

      {loading ? (
        <>
          <LoadingState label="Đang tải kho hàng..." />
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </>
      ) : rows.length === 0 ? (
        <EmptyState title="Chưa có dữ liệu tồn kho" description="Dữ liệu tồn kho sẽ xuất hiện khi cửa hàng tạo sản phẩm." icon="📦" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Không tìm thấy"
          description={`Không có kết quả cho “${q}”.`}
          action={
            <Button variant="outline" size="sm" onClick={() => setQ("")}>
              Xóa tìm kiếm
            </Button>
          }
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-3 xl:hidden">
            {filtered.map((r) => {
              const avail = r.quantity - r.reservedQuantity;
              const low = avail <= 5;
              return (
                <Card key={r.id} className="p-4">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{r.product?.name ?? r.productId}</p>
                  <p className="text-xs text-zinc-500">{r.product?.shop?.name ?? "—"}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-zinc-100 px-2.5 py-1 dark:bg-zinc-800">Tồn: {r.quantity}</span>
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                      Reserved: {r.reservedQuantity}
                    </span>
                    <span className={`rounded-full px-2.5 py-1 ${low ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"}`}>
                      Khả dụng: {avail}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <label htmlFor={`qty-${r.productId}`} className="sr-only">
                      Số lượng mới
                    </label>
                    <Input
                      id={`qty-${r.productId}`}
                      type="number"
                      min={0}
                      step={1}
                      value={edits[r.productId] ?? String(r.quantity)}
                      onChange={(e) => setEdits((s) => ({ ...s, [r.productId]: e.target.value }))}
                      className="!w-28"
                    />
                    <Button size="sm" loading={savingId === r.productId} onClick={() => void save(r.productId)}>
                      Lưu
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          <Table className="hidden xl:block">
            <thead>
              <tr>
                <TH>Sản phẩm</TH>
                <TH>Cửa hàng</TH>
                <TH className="text-right">Tồn kho</TH>
                <TH className="text-right">Reserved</TH>
                <TH className="text-right">Khả dụng</TH>
                <TH>Cập nhật</TH>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const avail = r.quantity - r.reservedQuantity;
                return (
                  <tr key={r.id}>
                    <TD className="max-w-xs font-medium text-zinc-900 dark:text-zinc-100">{r.product?.name ?? r.productId}</TD>
                    <TD className="text-xs text-zinc-500">{r.product?.shop?.name ?? "—"}</TD>
                    <TD className="text-right">{r.quantity}</TD>
                    <TD className="text-right text-amber-600">{r.reservedQuantity}</TD>
                    <TD className={`text-right font-medium ${avail <= 5 ? "text-rose-600" : "text-emerald-600"}`}>{avail}</TD>
                    <TD>
                      <div className="flex items-center gap-2">
                        <label htmlFor={`qty-d-${r.productId}`} className="sr-only">
                          Số lượng mới
                        </label>
                        <Input
                          id={`qty-d-${r.productId}`}
                          type="number"
                          min={0}
                          step={1}
                          value={edits[r.productId] ?? String(r.quantity)}
                          onChange={(e) => setEdits((s) => ({ ...s, [r.productId]: e.target.value }))}
                          className="!w-24"
                        />
                        <Button size="sm" loading={savingId === r.productId} onClick={() => void save(r.productId)}>
                          Lưu
                        </Button>
                      </div>
                    </TD>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </>
      )}

      {error != null && rows.length > 0 && !loading && <ErrorState message={error} onRetry={() => void load()} />}
    </div>
  );
}
