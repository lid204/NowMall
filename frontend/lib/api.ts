import { authStorage } from "./auth-storage";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export interface ApiError {
  statusCode: number;
  message: string | string[];
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: "USER" | "SELLER" | "ADMIN";
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResponse extends AuthTokens {
  user: AuthUser;
}

export interface Paged<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface Shop {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string | null;
  logo: string | null;
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  updatedAt: string;
}

export interface ProductImage {
  id: string;
  productId: string;
  imageUrl: string;
  sortOrder: number;
  isPrimary: boolean;
  createdAt: string;
}

export interface Inventory {
  id: string;
  productId: string;
  quantity: number;
  reservedQuantity: number;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  shopId: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string | null;
  price: string;
  status: "DRAFT" | "ACTIVE" | "INACTIVE";
  createdAt: string;
  updatedAt: string;
  images?: ProductImage[];
  inventory?: Inventory | null;
  shop?: Shop;
  category?: Category;
}

interface InventoryWithProduct extends Inventory {
  product?: { id: string; name: string; slug: string; shop?: { id: string; name: string } };
}

type QueryParams = Record<string, string | number | boolean | undefined>;

function toQuery(params: QueryParams): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && v !== null) qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const body: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const err = body as { message?: string | string[] } | null;
    const message = err?.message ?? `HTTP ${res.status}`;
    const error: ApiError = {
      statusCode: res.status,
      message: Array.isArray(message) ? message.join(", ") : message,
    };
    throw error;
  }

  return body as T;
}

function authed<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = authStorage.getAccessToken();
  return request<T>(path, options, token ?? undefined);
}

export const authApi = {
  register: (data: { email: string; password: string; fullName: string }) =>
    request<{ user: AuthUser }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  login: (data: { email: string; password: string }) =>
    request<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  refresh: (refreshToken: string) =>
    request<AuthTokens>("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    }),

  logout: (refreshToken: string) =>
    request<{ loggedOut: true }>("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    }),

  me: (accessToken: string) =>
      request<AuthUser>("/auth/me", { method: "GET" }, accessToken),
};

export interface ProductQuery {
  search?: string;
  categoryId?: string;
  shopId?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: 'price_asc' | 'price_desc' | 'newest' | 'name';
  page?: number;
  limit?: number;
}

export const catalogApi = {
  categories: () => request<Category[]>('/categories'),
  categoryById: (id: string) => request<Category>(`/categories/${id}`),
  shops: () => request<Shop[]>('/shops'),
  shopById: (id: string) => request<Shop>(`/shops/${id}`),
  shopProducts: (shopId: string, params: ProductQuery = {}) =>
    request<Paged<Product>>(`/shops/${shopId}/products${toQuery(params as unknown as QueryParams)}`),
  products: (params: ProductQuery = {}) =>
    request<Paged<Product>>(`/products${toQuery(params as unknown as QueryParams)}`),
  productById: (id: string) => request<Product>(`/products/${id}`),
};

export const sellerApi = {
  // shop
  getMyShop: () => authed<Shop>('/shops/me'),
  createShop: (data: { name: string; description?: string; logo?: string }) =>
    authed<Shop>('/shops', { method: 'POST', body: JSON.stringify(data) }),
  updateShop: (data: { name?: string; description?: string; logo?: string }) =>
    authed<Shop>('/shops/me', { method: 'PATCH', body: JSON.stringify(data) }),
  // products
  listProducts: (params: ProductQuery = {}) =>
    authed<Paged<Product>>(`/products/mine${toQuery(params as unknown as QueryParams)}`),
  getProduct: (id: string) => authed<Product>(`/products/mine/${id}`),
  createProduct: (data: {
    name: string;
    description?: string;
    price: string;
    categoryId: string;
    quantity?: number;
    images?: string[];
  }) => authed<Product>('/products', { method: 'POST', body: JSON.stringify(data) }),
  updateProduct: (id: string, data: { name?: string; description?: string; price?: string; categoryId?: string }) =>
    authed<Product>(`/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateProductStatus: (id: string, status: string) =>
    authed<Product>(`/products/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteProduct: (id: string, hard?: boolean) =>
    authed<unknown>(`/products/${id}${hard ? '?hard=true' : ''}`, { method: 'DELETE' }),
  // images
  addImage: (productId: string, data: { imageUrl: string; sortOrder?: number }) =>
    authed<ProductImage>(`/products/${productId}/images`, { method: 'POST', body: JSON.stringify(data) }),
  updateImage: (productId: string, imageId: string, data: { imageUrl?: string; sortOrder?: number }) =>
    authed<ProductImage>(`/products/${productId}/images/${imageId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteImage: (productId: string, imageId: string) =>
    authed<unknown>(`/products/${productId}/images/${imageId}`, { method: 'DELETE' }),
  // inventory
  getInventory: (productId: string) => authed<Inventory>(`/products/${productId}/inventory`),
  updateInventory: (productId: string, quantity: number) =>
    authed<Inventory>(`/products/${productId}/inventory`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
};

export const adminApi = {
  shops: (status?: string) =>
    authed<Shop[]>(`/admin/shops${status ? `?status=${status}` : ''}`),
  shopById: (id: string) => authed<Shop>(`/admin/shops/${id}`),
  updateShopStatus: (id: string, status: string) =>
    authed<Shop>(`/admin/shops/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  categories: () => authed<Category[]>('/admin/categories'),
  createCategory: (data: { name: string; description?: string; imageUrl?: string }) =>
    authed<Category>('/admin/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id: string, data: { name?: string; description?: string; imageUrl?: string }) =>
    authed<Category>(`/admin/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateCategoryStatus: (id: string, status: string) =>
    authed<Category>(`/admin/categories/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteCategory: (id: string) =>
    authed<{ id: string; deleted: boolean }>(`/admin/categories/${id}`, { method: 'DELETE' }),
  products: (params: ProductQuery & { status?: string } = {}) =>
    authed<Paged<Product>>(`/admin/products${toQuery(params as unknown as QueryParams)}`),
  productById: (id: string) => authed<Product>(`/admin/products/${id}`),
  updateProductStatus: (id: string, status: string) =>
    authed<Product>(`/admin/products/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  inventory: () => authed<InventoryWithProduct[]>('/admin/inventory'),
  inventoryByProduct: (productId: string) => authed<Inventory>(`/admin/inventory/${productId}`),
  updateInventory: (productId: string, quantity: number) =>
    authed<Inventory>(`/admin/inventory/${productId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
};

export { API_URL };
