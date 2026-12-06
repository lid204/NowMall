"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useRef, useState } from "react";
import { adminApi, type Paged, type Shop } from "../../../lib/api";
import { errMsg, SHOP_STATUS_LABELS } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  Table,
  TD,
  TH,
  useToast,
} from "../../../components/ui";

type AdminShop = Shop & {
  owner: { id: string; fullName: string; email: string };
};

type AdminShopQuery = {
  status?: string;
  search?: string;
  page: number;
  limit: number;
};

const LIMIT = 20;

function shopTone(s: string): "neutral" | "success" | "warning" | "error" {
  if (s === "ACTIVE") return "success";
  if (s === "PENDING") return "warning";
  return "error";
}

export default function AdminShopsPage() {
  const { push } = useToast();
  const [shops, setShops] = useState<AdminShop[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [actingId, setActingId] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const requestIdRef = useRef(0);
  const shopsApiRef = useRef(
    adminApi.shops as unknown as (query: AdminShopQuery) => Promise<Paged<AdminShop>>,
  );

  useEffect(() => {
    // Invalidate any in-flight query immediately, before the next debounced request starts.
    requestIdRef.current += 1;
    const trimmed = search.trim();
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void shopsApiRef.current({
      status: status || undefined,
      search: debouncedSearch || undefined,
      page,
      limit: LIMIT,
    })
      .then((res) => {
        if (cancelled || requestId !== requestIdRef.current) return;
        setShops(res.data);
        setTotal(res.meta.total);
        setTotalPages(Math.max(1, res.meta.totalPages));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled || requestId !== requestIdRef.current) return;
        setError(errMsg(err, "Không thể tải danh sách cửa hàng"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status, debouncedSearch, page, retryNonce]);

  const changeStatus = async (id: string, nextStatus: string) => {
    setActingId(id);
    setError(null);
    try {
      await adminApi.updateShopStatus(id, nextStatus);
      push("success", `Đã chuyển cửa hàng sang ${SHOP_STATUS_LABELS[nextStatus] ?? nextStatus}`);
      setRetryNonce((n) => n + 1);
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
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Input
              label="Tìm kiếm"
              placeholder="Tên cửa hàng, chủ shop hoặc email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="w-48">
            <Select
              label="Lọc theo trạng thái"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="PENDING">Chờ duyệt</option>
              <option value="ACTIVE">Hoạt động</option>
              <option value="SUSPENDED">Tạm khóa</option>
            </Select>
          </div>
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
          description={search || status ? "Thử điều chỉnh trạng thái hoặc từ khóa tìm kiếm." : "Chưa có cửa hàng nào trong hệ thống."}
          icon="🏪"
        />
      ) : (
        <>
          <p className="text-sm text-zinc-500">
            {total.toLocaleString("vi-VN")} cửa hàng · trang {page} / {totalPages}
          </p>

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
                <div className="mt-3 text-xs text-zinc-500">
                  <p>{s.owner.fullName}</p>
                  <p>{s.owner.email}</p>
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
                <TH>Chủ shop</TH>
                <TH>Slug</TH>
                <TH>Trạng thái</TH>
                <TH>Thao tác</TH>
              </tr>
            </thead>
            <tbody>
              {shops.map((s) => (
                <tr key={s.id}>
                  <TD className="font-medium text-zinc-900 dark:text-zinc-100">{s.name}</TD>
                  <TD>
                    <p className="text-sm text-zinc-900 dark:text-zinc-100">{s.owner.fullName}</p>
                    <p className="text-xs text-zinc-500">{s.owner.email}</p>
                  </TD>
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

          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="cửa hàng" />
        </>
      )}

      {error != null && shops.length > 0 && (
        <ErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />
      )}
    </div>
  );
}
