"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { RequireRole } from "../../../components/require-role";
import { adminApi, type Category } from "../../../lib/api";

export default function AdminCategoriesPage() {
  return (
    <RequireRole role="ADMIN">
      <AdminCategoriesInner />
    </RequireRole>
  );
}

function AdminCategoriesInner() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ name: string; description: string }>({ name: "", description: "" });
  const [editing, setEditing] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await adminApi.categories();
      setCategories(res);
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (editing == null) {
        await adminApi.createCategory({
          name: form.name.trim(),
          description: form.description.trim() || undefined,
        });
      } else {
        await adminApi.updateCategory(editing, {
          name: form.name.trim(),
          description: form.description.trim() || undefined,
        });
      }
      setForm({ name: "", description: "" });
      setEditing(null);
      await load();
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Admin — Categories</h1>
      <form onSubmit={submit} className="mt-4 flex max-w-3xl flex-wrap gap-2">
        <input
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="Tên category"
          className="w-56 rounded border px-3 py-2 text-sm dark:border-zinc-700"
        />
        <input
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          placeholder="Mô tả"
          className="w-56 rounded border px-3 py-2 text-sm dark:border-zinc-700"
        />
        <button type="submit" className="rounded-full bg-zinc-900 px-4 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900">
          {editing == null ? "Tạo" : "Cập nhật"}
        </button>
        {editing != null && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setForm({ name: "", description: "" });
            }}
            className="rounded-full border px-4 py-1.5 text-sm"
          >
            Hủy
          </button>
        )}
      </form>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}

      <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2">Tên</th>
              <th className="px-4 py-2">Slug</th>
              <th className="px-4 py-2">Trạng thái</th>
              <th className="px-4 py-2">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.id} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="px-4 py-2">{c.name}</td>
                <td className="px-4 py-2 text-xs text-zinc-500">{c.slug}</td>
                <td className="px-4 py-2">{c.status}</td>
                <td className="px-4 py-2">
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(c.id);
                        setForm({ name: c.name, description: c.description ?? "" });
                      }}
                      className="rounded border px-2 py-1 text-xs"
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminApi
                          .updateCategoryStatus(c.id, c.status === "ACTIVE" ? "INACTIVE" : "ACTIVE")
                          .then(() => load())
                          .catch((err: { message?: string }) => setError(err?.message ?? "Lỗi"))
                      }
                      className="rounded border px-2 py-1 text-xs"
                    >
                      {c.status === "ACTIVE" ? "Tắt" : "Bật"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminApi
                          .deleteCategory(c.id)
                          .then(() => load())
                          .catch((err: { message?: string }) => setError(err?.message ?? "Lỗi"))
                      }
                      className="rounded border px-2 py-1 text-xs text-rose-600"
                    >
                      Xóa
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {categories.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                  Chưa có category.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-zinc-500">
        Public chỉ nhìn thấy category ACTIVE. Xóa category đang được dùng sẽ chuyển thành
        INACTIVE thay vì xóa cứng.
      </p>
    </div>
  );
}
