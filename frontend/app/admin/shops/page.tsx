"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import { adminApi, type Shop } from "../../../lib/api";
import { errMsg, SHOP_STATUS_LABELS } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Select,
  Skeleton,
  Table,
  TD,
  TH,
  useToast,
} from "../../../components/ui";

function shopTone(s: string): "neutral" | "success" | "warning" | "error" {
  if (s === "ACTIVE") return "success";
  if (s === "PENDING") return "warning";
  return "error";
}

export default function AdminShopsPage() {
  const { push } = useToast();
  const [shops, setShops] = useState<Shop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [actingId, setActingId] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminApi
      .shops(filter || undefined)
      .then((res) => {
        if (cancelled) return;
        setShops(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải danh sách cửa hàng"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filter, retryNonce]);

  const changeStatus = async (id: string, status: string) => {
    setActingId(id);
    setError(null);
    try {
      await adminApi.updateShopStatus(id, status);
      push("success", `Đã chuyển cửa hàng sang ${SHOP_STATUS_LABELS[status] ?? status}`);
      const res = await adminApi.shops(filter || undefined);
      setShops(res);
    } catch (err: unknown) {
      const m = errMsg(err, "Đổi trạng thái cửa hàng thất bại");
      setError(m);
      push("error", m);
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title="Cửa hàng" description="Duyệt và quản lý trạng thái cửa hàng trên sàn." />

      <Card className="p-4">
        <div className="max-w-xs">
          <Select label="Lọc theo trạng thái" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Tất cả trạng thái</option>
            <option value="PENDING">Chờ duyệt</option>
            <option value="ACTIVE">Hoạt động</option>
            <option value="SUSPENDED">Tạm khóa</option>
          </Select>
        </div>
      </Card>

      {error != null && <Alert tone="error" onClose={() => setError(null)}>{error}</Alert>}

      {loading ? (
        <>
          <LoadingState label="Đang tải cửa hàng..." />
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </>
      ) : shops.length === 0 ? (
        <EmptyState
          title="Không có cửa hàng nào"
          description={filter ? `Không có cửa hàng ở trạng thái “${SHOP_STATUS_LABELS[filter] ?? filter}”.` : "Chưa có cửa hàng nào trong hệ thống."}
          icon="🏪"
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {shops.map((s) => (
              <Card key={s.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{s.name}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">/{s.slug}</p>
                  </div>
                  <Badge tone={shopTone(s.status)}>{SHOP_STATUS_LABELS[s.status] ?? s.status}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(["PENDING", "ACTIVE", "SUSPENDED"] as const).map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant={st === s.status ? "secondary" : "outline"}
                      disabled={st === s.status || actingId === s.id}
                      onClick={() => void changeStatus(s.id, st)}
                    >
                      {SHOP_STATUS_LABELS[st]}
                    </Button>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          <Table className="hidden md:block">
            <thead>
              <tr>
                <TH>Tên cửa hàng</TH>
                <TH>Slug</TH>
                <TH>Trạng thái</TH>
                <TH>Thao tác</TH>
              </tr>
            </thead>
            <tbody>
              {shops.map((s) => (
                <tr key={s.id}>
                  <TD className="font-medium text-zinc-900 dark:text-zinc-100">{s.name}</TD>
                  <TD className="text-xs text-zinc-500">/{s.slug}</TD>
                  <TD>
                    <Badge tone={shopTone(s.status)}>{SHOP_STATUS_LABELS[s.status] ?? s.status}</Badge>
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {(["PENDING", "ACTIVE", "SUSPENDED"] as const).map((st) => (
                        <Button
                          key={st}
                          size="sm"
                          variant={st === s.status ? "secondary" : "outline"}
                          disabled={st === s.status || actingId === s.id}
                          onClick={() => void changeStatus(s.id, st)}
                        >
                          {SHOP_STATUS_LABELS[st]}
                        </Button>
                      ))}
                    </div>
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}

      {error != null && shops.length > 0 && (
        <ErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />
      )}
    </div>
  );
}
