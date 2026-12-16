"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Table,
  TD,
  TH,
  useToast,
} from "../../../components/ui";
import {
  adminUsersApi,
  type AdminUser,
  type AdminUserRole,
  type AdminUserRoleFilter,
} from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { errMsg, fmtDateTime, SHOP_STATUS_LABELS, statusLabel } from "../../../lib/format";

const ROLE_LABELS: Record<AdminUserRole, string> = {
  BUYER: "Người mua",
  SELLER: "Người bán",
  ADMIN: "Quản trị viên",
};

type RoleTarget = { user: AdminUser; role: AdminUserRole };
type StatusTarget = { user: AdminUser; isActive: boolean };

function errorMessage(cause: unknown): string {
  return errMsg(cause, "Yêu cầu không thành công. Vui lòng thử lại.");
}

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<AdminUserRoleFilter>("ALL");
  const [page, setPage] = useState(1);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleTarget, setRoleTarget] = useState<RoleTarget | null>(null);
  const [statusTarget, setStatusTarget] = useState<StatusTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [provisioningNote, setProvisioningNote] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const response = await adminUsersApi.list({ search, role, page, limit: 20 });
        if (signal?.aborted) return;
        setUsers(response.data);
        setMeta(response.meta);
      } catch (cause: unknown) {
        if (signal?.aborted) return;
        setError(errorMessage(cause));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [page, role, search],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const updateRow = (updated: AdminUser) => {
    setUsers((rows) => rows.map((row) => (row.id === updated.id ? updated : row)));
  };

  const confirmRole = async () => {
    if (roleTarget == null || roleTarget.role === roleTarget.user.role) return;
    setSaving(true);
    setActionError(null);
    try {
      const result = await adminUsersApi.updateRole(roleTarget.user.id, roleTarget.role);
      updateRow(result.user);
      const targetName = result.user.fullName;
      if (roleTarget.role === "SELLER") {
        const detail = result.provisioning.shopCreated
          ? "Shop và ví mới đã được tạo"
          : result.provisioning.walletCreated
            ? "Shop hiện có được giữ lại, ví đã được bổ sung"
            : "Shop và ví hiện có được tái sử dụng";
        setProvisioningNote(`${targetName}: ${detail}.`);
        toast.push("success", `Nâng cấp seller thành công. ${detail}.`);
      } else {
        toast.push("success", `Đã cập nhật vai trò của ${targetName}.`);
      }
      setRoleTarget(null);
    } catch (cause: unknown) {
      setActionError(errorMessage(cause));
      toast.push("error", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  const confirmStatus = async () => {
    if (statusTarget == null) return;
    setSaving(true);
    setActionError(null);
    try {
      const result = await adminUsersApi.updateStatus(statusTarget.user.id, statusTarget.isActive);
      updateRow(result.user);
      toast.push("success", result.user.isActive ? "Đã mở khóa tài khoản." : "Đã khóa tài khoản.");
      setStatusTarget(null);
    } catch (cause: unknown) {
      setActionError(errorMessage(cause));
      toast.push("error", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  const closeActions = () => {
    setRoleTarget(null);
    setStatusTarget(null);
    setActionError(null);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Quản lý người dùng"
        description="Tìm kiếm, phân quyền và kiểm soát trạng thái tài khoản trên toàn sàn."
      />

      {provisioningNote != null && (
        <Card className="border-emerald-200 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:text-emerald-300">
          <div className="flex items-center justify-between gap-3">
            <span>{provisioningNote}</span>
            <button type="button" onClick={() => setProvisioningNote(null)} aria-label="Đóng thông báo provisioning" className="text-xs">✕</button>
          </div>
        </Card>
      )}

      <form onSubmit={applyFilters} className="grid gap-3 sm:grid-cols-[1fr_220px_auto]">
        <Input
          aria-label="Tìm theo tên hoặc email"
          placeholder="Tìm theo tên hoặc email..."
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />
        <Select
          aria-label="Lọc theo vai trò"
          value={role}
          onChange={(event) => {
            setRole(event.target.value as AdminUserRoleFilter);
            setPage(1);
          }}
        >
          <option value="ALL">Tất cả vai trò</option>
          <option value="BUYER">Người mua</option>
          <option value="SELLER">Người bán</option>
          <option value="ADMIN">Quản trị viên</option>
        </Select>
        <Button type="submit" variant="outline">Tìm kiếm</Button>
      </form>

      {error != null && <ErrorState message={error} onRetry={() => void load()} />}

      {loading && users.length === 0 && error == null && (
        <LoadingState label="Đang tải danh sách người dùng..." />
      )}

      {!loading && error == null && users.length === 0 && (
        <EmptyState title="Không tìm thấy người dùng" description="Thử thay đổi từ khóa hoặc bộ lọc vai trò." icon="👥" />
      )}

      {users.length > 0 && (
        <div className={loading ? "opacity-60" : undefined} aria-busy={loading}>
          <Table>
            <thead>
              <tr>
                <TH>Người dùng</TH>
                <TH>Vai trò</TH>
                <TH>Trạng thái</TH>
                <TH>Shop</TH>
                <TH>Ngày tạo</TH>
                <TH className="text-right">Thao tác</TH>
              </tr>
            </thead>
            <tbody>
              {users.map((item) => {
                const isSelf = item.id === currentUser?.id;
                return (
                  <tr key={item.id}>
                    <TD>
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">{item.fullName}</p>
                      <p className="text-xs text-zinc-500">{item.email}</p>
                    </TD>
                    <TD><Badge tone={item.role === "ADMIN" ? "info" : item.role === "SELLER" ? "success" : "neutral"}>{ROLE_LABELS[item.role]}</Badge></TD>
                    <TD>
                      <Badge tone={item.isActive ? "success" : "error"}>
                        {item.isActive ? "Đang hoạt động" : "Đã khóa"}
                      </Badge>
                    </TD>
                    <TD>
                      {item.shop == null ? (
                        <span className="text-xs text-zinc-400">Chưa có</span>
                      ) : (
                        <div className="text-xs">
                          <p className="font-medium">{item.shop.name}</p>
                          <p className="text-zinc-500">{statusLabel(SHOP_STATUS_LABELS, item.shop.status)}</p>
                        </div>
                      )}
                    </TD>
                    <TD className="text-xs text-zinc-500">{fmtDateTime(item.createdAt)}</TD>
                    <TD>
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isSelf}
                          title={isSelf ? "Không thể tự thay đổi vai trò quản trị" : undefined}
                          onClick={() => {
                            setActionError(null);
                            setRoleTarget({ user: item, role: item.role });
                          }}
                        >
                          Đổi vai trò
                        </Button>
                        <Button
                          size="sm"
                          variant={item.isActive ? "danger" : "success"}
                          disabled={isSelf && item.isActive}
                          title={isSelf && item.isActive ? "Không thể tự khóa tài khoản" : undefined}
                          onClick={() => {
                            setActionError(null);
                            setStatusTarget({ user: item, isActive: !item.isActive });
                          }}
                        >
                          {item.isActive ? "Khóa" : "Mở khóa"}
                        </Button>
                      </div>
                    </TD>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} unitLabel="người dùng" onChange={setPage} />
        </div>
      )}

      <Modal
        open={roleTarget != null}
        onClose={closeActions}
        title="Cập nhật vai trò"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={closeActions} disabled={saving}>Hủy</Button>
            <Button
              size="sm"
              loading={saving}
              disabled={roleTarget == null || roleTarget.role === roleTarget.user.role}
              onClick={() => void confirmRole()}
            >
              Xác nhận
            </Button>
          </>
        }
      >
        {roleTarget != null && (
          <div className="space-y-3">
            <p>
              Chọn vai trò mới cho <strong>{roleTarget.user.fullName}</strong>. Vai trò hiện tại:{" "}
              <strong>{ROLE_LABELS[roleTarget.user.role]}</strong>.
            </p>
            <Select
              aria-label="Vai trò mới"
              value={roleTarget.role}
              onChange={(event) => setRoleTarget({ ...roleTarget, role: event.target.value as AdminUserRole })}
            >
              <option value="BUYER">Người mua</option>
              <option value="SELLER">Người bán</option>
              <option value="ADMIN">Quản trị viên</option>
            </Select>
            {roleTarget.role === "SELLER" && (
              <p className="text-xs text-zinc-500">
                Hệ thống sẽ tạo shop mặc định và ví trong cùng một giao dịch nếu tài khoản chưa có.
              </p>
            )}
            {actionError != null && <p role="alert" className="text-sm text-rose-600">{actionError}</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={statusTarget != null}
        title={statusTarget?.isActive ? "Mở khóa tài khoản" : "Khóa tài khoản"}
        message={`${statusTarget?.isActive ? "Mở khóa" : "Khóa"} tài khoản ${statusTarget?.user.fullName ?? ""}?`}
        confirmLabel={statusTarget?.isActive ? "Mở khóa" : "Khóa"}
        danger={statusTarget?.isActive !== true}
        loading={saving}
        onConfirm={() => void confirmStatus()}
        onCancel={closeActions}
      />
    </div>
  );
}
