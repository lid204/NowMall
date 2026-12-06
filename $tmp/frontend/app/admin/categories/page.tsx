"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useMemo, useState } from "react";
import { adminApi, type Category } from "../../../lib/api";
import { errMsg } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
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

export default function AdminCategoriesPage() {
  const { push } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ name: string; description: string }>({ name: "", description: "" });
  const [editing, setEditing] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const res = await adminApi.categories();
      setCategories(res);
    } catch (err: unknown) {
      setError(errMsg(err, "Không thể tải danh mục"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void adminApi
      .categories()
      .then((res) => {
        if (cancelled) return;
        setCategories(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải danh mục"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);


  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (name === "") {
      push("error", "Tên danh mục không được để trống");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (editing == null) {
        await adminApi.createCategory({ name, description: form.description.trim() || undefined });
        push("success", "Đã tạo danh mục");
      } else {
        await adminApi.updateCategory(editing, { name, description: form.description.trim() || undefined });
        push("success", "Đã cập nhật danh mục");
      }
      setForm({ name: "", description: "" });
      setEditing(null);
      await load();
    } catch (err: unknown) {
      const m = errMsg(err, "Lưu danh mục thất bại");
      setError(m);
      push("error", m);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (c: Category) => {
    const next = c.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    setBusyId(c.id);
    setError(null);
    try {
      await adminApi.updateCategoryStatus(c.id, next);
      push("success", next === "ACTIVE" ? "Đã bật danh mục" : "Đã tắt danh mục");
      await load();
    } catch (err: unknown) {
      const m = errMsg(err, "Đổi trạng thái thất bại");
      setError(m);
      push("error", m);
    } finally {
      setBusyId(null);
    }
  };

  const doDelete = async () => {
    if (deleteId == null) return;
    setBusyId(deleteId);
    setError(null);
    try {
      await adminApi.deleteCategory(deleteId);
      push("success", "Đã xóa danh mục");
      await load();
    } catch (err: unknown) {
      const m = errMsg(err, "Xóa danh mục thất bại — danh mục đang được sản phẩm sử dụng sẽ chỉ chuyển sang INACTIVE");
      setError(m);
      push("error", m);
    } finally {
      setBusyId(null);
      setDeleteId(null);
    }
  };

  const editingName = useMemo(
    () => (editing != null ? categories.find((c) => c.id === editing)?.name ?? "" : ""),
    [editing, categories],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Danh mục"
        description="Quản lý danh mục sản phẩm. Chỉ danh mục ACTIVE hiển thị với khách hàng."
      />

      <Card className="p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          {editing == null ? "Tạo danh mục mới" : `Chỉnh sửa: ${editingName}`}
        </h2>
        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Tên danh mục *"
              placeholder="Ví dụ: Thời trang nam"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
            <Input
              label="Mô tả"
              placeholder="Mô tả ngắn (tùy chọn)"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={submitting} disabled={submitting}>
              {editing == null ? "Tạo danh mục" : "Cập nhật"}
            </Button>
            {editing != null && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditing(null);
                  setForm({ name: "", description: "" });
                }}
              >
                Hủy chỉnh sửa
              </Button>
            )}
          </div>
        </form>
      </Card>

      {error != null && <Alert tone="error" onClose={() => setError(null)}>{error}</Alert>}

      {loading ? (
        <>
          <LoadingState label="Đang tải danh mục..." />
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        </>
      ) : categories.length === 0 ? (
        <EmptyState title="Chưa có danh mục nào" description="Tạo danh mục đầu tiên bằng biểu mẫu phía trên." icon="🏷️" />
      ) : (
        <>
          {/* Mobile */}
          <div className="space-y-3 xl:hidden">
            {categories.map((c) => (
              <Card key={c.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{c.name}</p>
                    <p className="text-xs text-zinc-500">/{c.slug}</p>
                    {c.description != null && c.description !== "" && (
                      <p className="mt-1 text-xs text-zinc-500">{c.description}</p>
                    )}
                  </div>
                  <Badge tone={c.status === "ACTIVE" ? "success" : "neutral"}>{c.status === "ACTIVE" ? "Hoạt động" : "Tạm tắt"}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditing(c.id);
                      setForm({ name: c.name, description: c.description ?? "" });
                    }}
                  >
                    Sửa
                  </Button>
                  <Button size="sm" variant="outline" loading={busyId === c.id} onClick={() => void toggleStatus(c)}>
                    {c.status === "ACTIVE" ? "Tắt" : "Bật"}
                  </Button>
                  <Button size="sm" variant="danger" loading={busyId === c.id} onClick={() => setDeleteId(c.id)}>
                    Xóa
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          <Table className="hidden xl:block">
            <thead>
              <tr>
                <TH>Tên</TH>
                <TH>Slug</TH>
                <TH>Trạng thái</TH>
                <TH>Thao tác</TH>
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id}>
                  <TD>
                    <div>
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">{c.name}</p>
                      {c.description != null && c.description !== "" && (
                        <p className="max-w-xs truncate text-xs text-zinc-500">{c.description}</p>
                      )}
                    </div>
                  </TD>
                  <TD className="text-xs text-zinc-500">/{c.slug}</TD>
                  <TD>
                    <Badge tone={c.status === "ACTIVE" ? "success" : "neutral"}>
                      {c.status === "ACTIVE" ? "Hoạt động" : "Tạm tắt"}
                    </Badge>
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditing(c.id);
                          setForm({ name: c.name, description: c.description ?? "" });
                        }}
                      >
                        Sửa
                      </Button>
                      <Button size="sm" variant="outline" loading={busyId === c.id} onClick={() => void toggleStatus(c)}>
                        {c.status === "ACTIVE" ? "Tắt" : "Bật"}
                      </Button>
                      <Button size="sm" variant="danger" loading={busyId === c.id} onClick={() => setDeleteId(c.id)}>
                        Xóa
                      </Button>
                    </div>
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}

      {error != null && categories.length > 0 && !loading && <ErrorState message={error} onRetry={() => void load()} />}

      <p className="text-center text-xs text-zinc-400">
        Chỉ danh mục <span className="font-medium">ACTIVE</span> hiển thị với khách hàng. Danh mục đang được sản phẩm sử dụng khi xóa sẽ tự chuyển sang INACTIVE.
      </p>

      <ConfirmDialog
        open={deleteId != null}
        title="Xóa danh mục?"
        message={`Xóa danh mục “${deleteId != null ? (categories.find((c) => c.id === deleteId)?.name ?? "") : ""}”? Nếu đang được sản phẩm sử dụng, hệ thống sẽ chuyển sang INACTIVE thay vì xóa cứng.`}
        confirmLabel="Xóa"
        cancelLabel="Hủy"
        danger
        loading={busyId === deleteId}
        onConfirm={() => void doDelete()}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
