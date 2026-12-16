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

export interface UserAddress {
  id: string;
  userId: string;
  receiverName: string;
  phoneNumber: string;
  province: string;
  district: string;
  ward: string;
  streetAddress: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AddressInput = Pick<
  UserAddress,
  'receiverName' | 'phoneNumber' | 'province' | 'district' | 'ward' | 'streetAddress'
> & { isDefault?: boolean };

export interface SellerWallet {
  id: string;
  shopId: string;
  balance: string;
  holdBalance: string;
  pendingBalance: string;
  createdAt: string;
  updatedAt: string;
}

export type WithdrawalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED';

export interface WithdrawalRequest {
  id: string;
  shopId: string;
  amount: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: WithdrawalStatus;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
  shop?: { id: string; name: string; slug: string };
}

export interface Shop {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string | null;
  logo: string | null;
  returnAddress?: string | null;
  returnPhone?: string | null;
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
  discountPercent: number;
  discountEndsAt: string | null;
  finalPrice: string;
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

export function toQuery(params: QueryParams): string {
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

  const text = await res.text();
  let body: unknown = null;
  if (text !== "") {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    const err = body as { message?: string | string[] } | null;
    const message = err?.message ?? `HTTP ${res.status}`;
    const error: ApiError = {
      statusCode: res.status,
      message: Array.isArray(message) ? message.join(", ") : message,
    };
    throw error;
  }

  if (res.status === 204) return undefined as T;
  if (body == null) {
    const error: ApiError = {
      statusCode: res.status,
      message: "Máy chủ trả về dữ liệu không hợp lệ.",
    };
    throw error;
  }

  return body as T;
}

/**
 * Single-flight access-token refresh. Concurrent 401s share one refresh call
 * so an expired token does not turn every dashboard request into a failure.
 */
let refreshInFlight: Promise<string | null> | null = null;

function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight != null) return refreshInFlight;
  const refreshToken = authStorage.getRefreshToken();
  if (refreshToken == null) return Promise.resolve(null);
  const run = (async (): Promise<string | null> => {
    try {
      const tokens = await authApi.refresh(refreshToken);
      authStorage.setTokens(tokens.accessToken, tokens.refreshToken);
      return tokens.accessToken;
    } catch {
      authStorage.clear();
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  refreshInFlight = run;
  return run;
}

async function authed<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = authStorage.getAccessToken();
  try {
    return await request<T>(path, options, token ?? undefined);
  } catch (err: unknown) {
    const statusCode = (err as ApiError | null)?.statusCode;
    if (statusCode !== 401) throw err;
    const fresh = await refreshAccessToken();
    if (fresh == null) throw err;
    return request<T>(path, options, fresh);
  }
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

  verifyPassword: (password: string) =>
    authed<{ verified: true }>("/auth/verify-password", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),

  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    authed<{ message: string }>("/auth/change-password", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  forgotPassword: (data: { email: string }) =>
    request<{ message: string; devOtp?: string }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  resetPassword: (data: { email: string; otp: string; newPassword: string }) =>
    request<{ message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(data),
    }),
};

export interface ProductQuery {
  search?: string;
  categoryId?: string;
  shopId?: string;
  minPrice?: number;
  maxPrice?: number;
  discountedOnly?: boolean;
  sort?: 'price_asc' | 'price_desc' | 'newest' | 'name';
  page?: number;
  limit?: number;
}

export interface ProductDiscountInput {
  discountPercent: number;
  discountEndsAt?: string | null;
}

export interface BulkDiscountResult {
  count: number;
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
  updateShop: (data: {
    name?: string;
    description?: string;
    logo?: string;
    returnAddress?: string;
    returnPhone?: string;
  }) =>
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
  updateProductDiscount: (id: string, data: ProductDiscountInput) =>
    authed<Product>(`/seller/products/${id}/discount`, { method: 'PATCH', body: JSON.stringify(data) }),
  clearProductDiscount: (id: string) =>
    authed<Product>(`/seller/products/${id}/discount`, { method: 'DELETE' }),
  updateAllProductDiscounts: (data: ProductDiscountInput) =>
    authed<BulkDiscountResult>('/seller/products/discount/bulk', { method: 'PATCH', body: JSON.stringify(data) }),
  clearAllProductDiscounts: () =>
    authed<BulkDiscountResult>('/seller/products/discount/bulk', { method: 'DELETE' }),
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

export type AdminShop = Shop & {
  owner: { id: string; fullName: string; email: string };
};

export const adminApi = {
  shops: (params: { status?: string; search?: string; page?: number; limit?: number } = {}) =>
    authed<Paged<AdminShop>>(`/admin/shops${toQuery(params as unknown as QueryParams)}`),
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
  updateProductDiscount: (id: string, data: ProductDiscountInput) =>
    authed<Product>(`/admin/products/${id}/discount`, { method: 'PATCH', body: JSON.stringify(data) }),
  clearProductDiscount: (id: string) =>
    authed<Product>(`/admin/products/${id}/discount`, { method: 'DELETE' }),
  updateAllProductDiscounts: (data: ProductDiscountInput) =>
    authed<BulkDiscountResult>('/admin/products/discount/bulk', { method: 'PATCH', body: JSON.stringify(data) }),
  clearAllProductDiscounts: () =>
    authed<BulkDiscountResult>('/admin/products/discount/bulk', { method: 'DELETE' }),
  inventory: () => authed<InventoryWithProduct[]>('/admin/inventory'),
  inventoryByProduct: (productId: string) => authed<Inventory>(`/admin/inventory/${productId}`),
  updateInventory: (productId: string, quantity: number) =>
    authed<Inventory>(`/admin/inventory/${productId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
};

// ── Phase 4: cart/checkout/payment ─────────────────────────────────────
export interface CartItem {
  id: string;
  productId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  available: number;
  product: {
    id: string;
    name: string;
    slug: string;
    status: string;
    price: string;
    shop: { id: string; name: string; slug: string };
    image: string | null;
  };
}

export interface CartSummary {
  id: string;
  userId: string;
  items: CartItem[];
  subtotal: string;
  total: string;
  itemCount: number;
}

export interface CheckoutItemEntry {
  cartItemId: string;
  productId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  product: { id: string; name: string; slug: string; image: string | null };
  shop: { id: string; name: string; slug: string };
}

export interface CheckoutSummary {
  items: CheckoutItemEntry[];
  shops: {
    shopId: string;
    shopName: string;
    subtotal: string;
    itemIds: string[];
    // Phase 7 backend price breakdown (display-only — backend stays source of truth).
    sellerDiscount?: string;
    shippingFee?: string;
    shippingDiscount?: string;
    customerPaid?: string;
  }[];
  subtotal: string;
  productAmount?: string;
  total: string;
  customerPaidAmount?: string;
  sellerDiscountAmount?: string;
  adminDiscountAmount?: string;
  shippingFee?: string;
  shippingDiscountAmount?: string;
  itemCount: number;
  paymentMethod: 'VNPAY';
}

export interface Payment {
  id: string;
  userId: string;
  amount: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';
  paymentMethod: 'VNPAY';
  vnpTxnRef: string;
  vnpAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentDetail {
  payment: Payment;
  transactions: {
    id: string;
    paymentId: string;
    provider: string;
    amount: number;
    status: string;
    responseCode: string | null;
    transactionNo: string | null;
    bankCode: string | null;
    payDate: string | null;
    createdAt: string;
  }[];
}

export const cartApi = {
  get: () => authed<CartSummary>('/cart'),
  add: (data: { productId: string; quantity: number }) =>
    authed<CartSummary>('/cart/items', { method: 'POST', body: JSON.stringify(data) }),
  update: (itemId: string, quantity: number) =>
    authed<CartSummary>(`/cart/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
  remove: (itemId: string) =>
    authed<CartSummary>(`/cart/items/${itemId}`, { method: 'DELETE' }),
  clear: () => authed<CartSummary>('/cart', { method: 'DELETE' }),
};

export const checkoutApi = {
  prepare: (itemIds?: string[]) =>
    authed<CheckoutSummary>('/checkout/prepare', {
      method: 'POST',
      body: JSON.stringify({ itemIds: itemIds ?? [] }),
    }),
};

export const addressesApi = {
  list: () => authed<UserAddress[]>('/addresses'),
  get: (id: string) => authed<UserAddress>(`/addresses/${id}`),
  create: (data: AddressInput) =>
    authed<UserAddress>('/addresses', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<AddressInput>) =>
    authed<UserAddress>(`/addresses/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  setDefault: (id: string) =>
    authed<UserAddress>(`/addresses/${id}/default`, { method: 'PATCH', body: '{}' }),
  remove: (id: string) => authed<{ id: string }>(`/addresses/${id}`, { method: 'DELETE' }),
};

export const paymentsApi = {
  createVnpay: (params?: { itemIds?: string[]; addressId?: string } | string[]) => {
    const normalized = Array.isArray(params) ? { itemIds: params } : (params ?? {});
    return authed<{ payment: Payment; paymentUrl: string }>('/payments/vnpay/create', {
      method: 'POST',
      body: JSON.stringify(normalized),
    });
  },
  list: () => authed<Payment[]>('/payments'),
  get: (id: string) => authed<PaymentDetail>(`/payments/${id}`),
  cancel: (id: string) =>
    authed<Payment>(`/payments/${id}/cancel`, { method: 'PATCH', body: '{}' }),
  // Called by the payment/result page with the VNPAY query (no JWT — public verify)
  vnpayReturn: (query: Record<string, string | string[] | undefined>) =>
    request<Payment>(`/payments/vnpay/return${toQuery(query as unknown as QueryParams)}`),
};

// ── Phase 5: orders ─────────────────────────────────────
export type OrderStatus =
  | 'PREPARING'
  | 'PACKED'
  | 'SHIPPING'
  | 'ARRIVED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  unitPrice: string;
  quantity: number;
  returnedQuantity: number;
  returnableQuantity: number;
  subtotal: string;
  createdAt: string;
}

export interface OrderStatusHistoryEntry {
  id: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByUserId: string | null;
  createdAt: string;
}

export interface OrderReturnPolicy {
  hasOpenReturn: boolean;
  hasEffectiveReturn: boolean;
  openReturnId: string | null;
  canCreateReturn: boolean;
  canComplete: boolean;
  createReturnReason: string | null;
  completeReason: string | null;
}

export interface Order {
  id: string;
  orderCode: string;
  userId: string;
  shopId: string;
  paymentId: string;
  checkoutGroupId: string;
  status: OrderStatus;
  subtotal: string;
  totalAmount: string;
  shippingAddressSnapshot: unknown;
  carrierName: string | null;
  trackingCode: string | null;
  estimatedDelivery: string | null;
  packedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items?: OrderItem[];
  statusHistory?: OrderStatusHistoryEntry[];
  returnPolicy?: OrderReturnPolicy;
  shop?: { id: string; name: string; slug: string } | null;
  user?: { id: string; fullName: string; email: string } | null;
  payment?: {
    id: string;
    status: string;
    paymentMethod: string;
    amount: string;
    createdAt: string;
  } | null;
  /** Per-order escrow state (seller detail only): HELD = credited to holdBalance, LEGACY_CREDITED = pre-escrow direct credit, NOT_CREDITED = never credited. */
  escrowStatus?: "NOT_CREDITED" | "HELD" | "LEGACY_CREDITED";
  /** True only when the current escrow repair request moved money into holdBalance. */
  escrowCreditedNow?: boolean;
}

export const ordersApi = {
  list: (params: { status?: string; page?: number; limit?: number } = {}) =>
    authed<Paged<Order>>(`/orders${toQuery(params as unknown as QueryParams)}`),
  get: (id: string) => authed<Order>(`/orders/${id}`),
  cancel: (id: string) =>
    authed<Order>(`/orders/${id}/cancel`, { method: 'PATCH', body: '{}' }),
  complete: (id: string) =>
    authed<Order>(`/orders/${id}/complete`, { method: 'PATCH', body: '{}' }),
};

export const sellerOrdersApi = {
  list: (params: { status?: string; page?: number; limit?: number } = {}) =>
    authed<Paged<Order>>(`/seller/orders${toQuery(params as unknown as QueryParams)}`),
  get: (id: string) => authed<Order>(`/seller/orders/${id}`),
  updateStatus: (
    id: string,
    status: string,
    tracking?: { carrierName: string; trackingCode: string; estimatedDelivery?: string },
  ) =>
    authed<Order>(`/seller/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...tracking }),
    }),
};

export const sellerWalletApi = {
  get: () => authed<SellerWallet>('/seller/wallet'),
  withdrawals: (params: { status?: WithdrawalStatus; page?: number; limit?: number } = {}) =>
    authed<Paged<WithdrawalRequest>>(`/seller/wallet/withdrawals${toQuery(params as unknown as QueryParams)}`),
  createWithdrawal: (data: { amount: number; bankName: string; accountNumber: string; accountName: string }) =>
    authed<WithdrawalRequest>('/seller/wallet/withdrawals', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export const adminWithdrawalsApi = {
  list: (params: { status?: WithdrawalStatus; page?: number; limit?: number } = {}) =>
    authed<Paged<WithdrawalRequest>>(`/admin/withdrawals${toQuery(params as unknown as QueryParams)}`),
  approve: (id: string, adminNote?: string) =>
    authed<WithdrawalRequest>(`/admin/withdrawals/${id}/approve`, {
      method: 'PATCH', body: JSON.stringify({ adminNote }),
    }),
  reject: (id: string, adminNote?: string) =>
    authed<WithdrawalRequest>(`/admin/withdrawals/${id}/reject`, {
      method: 'PATCH', body: JSON.stringify({ adminNote }),
    }),
  complete: (id: string, adminNote?: string) =>
    authed<WithdrawalRequest>(`/admin/withdrawals/${id}/complete`, {
      method: 'PATCH', body: JSON.stringify({ adminNote }),
    }),
};

export const adminOrdersApi = {
  list: (params: { status?: string; shopId?: string; page?: number; limit?: number } = {}) =>
    authed<Paged<Order>>(`/admin/orders${toQuery(params as unknown as QueryParams)}`),
  get: (id: string) => authed<Order>(`/admin/orders/${id}`),
  forceRefund: (id: string, reason: string) =>
    authed<ShopReturn>(`/admin/orders/${id}/force-refund`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
};

// ── Phase 1B: seller operations + finance report ────────────────────
export interface SellerDashboardBadges {
  preparingOrders: number;
  pendingReturns: number;
}

export interface SellerDashboardResponse {
  shop: { id: string; name: string; slug: string };
  kpis: {
    preparingOrders: number;
    shippingOrders: number;
    lowStockProducts: number;
    monthlyOrders: number;
  };
  dailyOrders: { date: string; orders: number }[];
  ordersByStatus: Record<string, number>;
  preparingOrders: {
    id: string;
    orderCode: string;
    createdAt: string;
    customerName: string;
    itemCount: number;
  }[];
}

export interface SellerAnalyticsResponse {
  shop: { id: string; name: string; slug: string };
  period: { from: string | null; to: string; preset: "7d" | "30d" | "all" };
  totals: { gmv: string; platformFee: string; netRevenue: string };
  dailyNetRevenue: { date: string; netRevenue: string }[];
  topProducts: {
    productId: string;
    productName: string;
    quantitySold: number;
    revenue: string;
  }[];
}

export type SellerAnalyticsPeriod = SellerAnalyticsResponse["period"]["preset"];

export const sellerDashboardApi = {
  get: () => authed<SellerDashboardResponse>("/seller/dashboard"),
  badges: () => authed<SellerDashboardBadges>("/seller/dashboard/badges"),
};

export const sellerAnalyticsApi = {
  get: (params: { period?: SellerAnalyticsPeriod } = {}) =>
    authed<SellerAnalyticsResponse>(`/seller/analytics${toQuery(params as unknown as QueryParams)}`),
};

// ── Phase 7: Admin finance + dashboard ──────────────────────────────
export interface AdminDashboardStats {
  counts: { users: number; sellers: number; shops: number; products: number; orders: number; totalInventory: number };
  byStatus: Record<string, number>;
  recentOrders: { id: string; orderCode: string; status: string; totalAmount: string; shopName: string | null; createdAt: string }[];
}

export interface AdminFinanceOverview {
  period: { from: string; to: string; preset: string };
  counts: { users: number; sellers: number; shops: number; products: number; orders: number; ordersSuccess: number };
  finance: {
    grossProductAmount: string; customerPaid: string; platformFee: string;
    sellerSettlement: string; adminExpense: string; shippingSubsidy: string;
  };
  transactionsByType: Record<string, { sum: string; count: number }>;
  settlementsByStatus: Record<string, number>;
  financeCounts: { financeTxns: number; fees: number; settlements: number };
  series: { date: string; revenue: string }[];
}

export interface FinancialTransaction {
  id: string; paymentId: string; orderId: string; type: string; amount: string;
  status: string; reference: string | null; createdAt: string;
}

export interface PlatformFeeRow {
  id: string; orderId: string; shopId: string; feeRate: string; feeAmount: string;
  calculationBase: string; createdAt: string;
}

export interface SellerSettlement {
  id: string; shopId: string; orderId: string; grossAmount: string; sellerDiscount: string;
  adminDiscount: string; platformFee: string; sellerAmount: string; status: string; createdAt: string;
}

export interface PromotionRow {
  id: string; code: string; name: string; discountType: string; discountValue: string;
  maxDiscount: string | null; minOrderAmount: string | null; discountBearer: string;
  scope: string; shopId: string | null; status: string; startAt: string | null;
  endAt: string | null; usageLimit: number | null; usageCount: number; isFreeship: boolean;
  createdAt: string;
}

export interface OrderFinanceDetail {
  order: Order;
  transactions: FinancialTransaction[];
  platformFee: PlatformFeeRow | null;
  settlement: SellerSettlement | null;
  reconciliation: { sumTxnAmount: string };
}

export interface AdminDashboardOverview {
  period: { preset: "7d" | "30d"; from: string; to: string };
  kpis: {
    gmv: string;
    platformRevenue: string;
    validOrders: number;
    activeShops: number;
  };
  triage: {
    pendingWithdrawals: number;
    openReturns: number;
    livestreamReports: number;
  };
  trend: { date: string; gmv: string; orders: number }[];
}

export type AdminUserRole = "BUYER" | "SELLER" | "ADMIN";
export type AdminUserRoleFilter = "ALL" | AdminUserRole;

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  role: AdminUserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  shop: { id: string; name: string; slug: string; status: "PENDING" | "ACTIVE" | "SUSPENDED" } | null;
}

export interface AdminUserRoleUpdate {
  user: AdminUser;
  provisioning: {
    shopCreated: boolean;
    walletCreated: boolean;
    shop: AdminUser["shop"];
  };
}

export type AdminReportsPeriod = "7d" | "30d" | "all";

export interface AdminReportsResponse {
  period: { preset: AdminReportsPeriod; from: string | null; to: string };
  cashflow: {
    gmv: string;
    escrowBalance: string;
    availableSellerBalance: string;
    completedWithdrawals: string;
    platformFee: string;
  };
  dailyCashflow: {
    date: string;
    gmv: string;
    platformFee: string;
    completedWithdrawals: string;
  }[];
  topProducts: {
    productId: string;
    productName: string;
    shop: { id: string; name: string };
    quantitySold: number;
    revenue: string;
  }[];
  slowMovingProducts: {
    productId: string;
    productName: string;
    shop: { id: string; name: string };
    quantity: number;
    reservedQuantity: number;
    availableQuantity: number;
  }[];
}

export interface AdminDashboardBadges {
  pendingWithdrawals: number;
  openReturns: number;
  pendingLivestreamReports: number;
}

export const adminDashboardApi = {
  stats: () => authed<AdminDashboardStats>('/admin/dashboard/stats'),
  overview: (params: { period?: "7d" | "30d" } = {}) =>
    authed<AdminDashboardOverview>(`/admin/dashboard/overview${toQuery(params)}`),
  badges: () => authed<AdminDashboardBadges>('/admin/dashboard/badges'),
};

export const adminUsersApi = {
  list: (params: { search?: string; role?: AdminUserRoleFilter; page?: number; limit?: number } = {}) =>
    authed<Paged<AdminUser>>(`/admin/users${toQuery(params)}`),
  updateRole: (id: string, role: AdminUserRole) =>
    authed<AdminUserRoleUpdate>(`/admin/users/${id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  updateStatus: (id: string, isActive: boolean) =>
    authed<{ user: AdminUser }>(`/admin/users/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    }),
};

export const adminReportsApi = {
  get: (params: { period?: AdminReportsPeriod } = {}) =>
    authed<AdminReportsResponse>(`/admin/reports${toQuery(params)}`),
};

export const adminFinanceApi = {
  overview: (params: { period?: string; from?: string; to?: string } = {}) =>
    authed<AdminFinanceOverview>(`/admin/finance/overview${toQuery(params as unknown as QueryParams)}`),
  transactions: (params: { page?: number; limit?: number; type?: string } = {}) =>
    authed<Paged<FinancialTransaction>>(`/admin/finance/transactions${toQuery(params as unknown as QueryParams)}`),
  fees: (params: { page?: number; limit?: number } = {}) =>
    authed<Paged<PlatformFeeRow>>(`/admin/finance/fees${toQuery(params as unknown as QueryParams)}`),
  settlements: (params: { page?: number; limit?: number; status?: string } = {}) =>
    authed<Paged<SellerSettlement>>(`/admin/finance/settlements${toQuery(params as unknown as QueryParams)}`),
  settle: (id: string) =>
    authed<SellerSettlement>(`/admin/finance/settlements/${id}/settle`, { method: 'PATCH', body: '{}' }),
  orderFinance: (id: string) => authed<OrderFinanceDetail>(`/admin/finance/orders/${id}`),
};

// ── Phase 8: returns / refunds ───────────────────────────────────────
export type ReturnStatus =
  | 'REQUESTED'
  | 'PENDING'
  | 'APPROVED'
  | 'RETURNING'
  | 'RETURNED'
  | 'REFUNDED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'RECEIVED'
  | 'REFUNDING'
  | 'COMPLETED';

export interface ReturnItem {
  id: string;
  returnId: string;
  orderItemId: string;
  quantity: number;
  reason?: string;
  reasonNote?: string | null;
  createdAt: string;
  orderItem?: { id: string; productName: string; unitPrice: string; quantity: number } | null;
}

export interface ReturnHistoryEntry {
  id: string;
  returnId: string;
  fromStatus: ReturnStatus | null;
  toStatus: ReturnStatus;
  changedByUserId: string | null;
  note?: string | null;
  createdAt: string;
}

export interface ShopReturn {
  id: string;
  userId: string;
  orderId: string;
  shopId: string;
  reason: string;
  status: ReturnStatus;
  evidenceUrls?: string[] | null;
  returnCarrierName?: string | null;
  returnTrackingCode?: string | null;
  returnAddressSnapshot?: {
    address?: string | null;
    phone?: string | null;
  } | null;
  adminNote?: string | null;
  createdAt: string;
  updatedAt: string;
  items?: ReturnItem[];
  statusHistory?: ReturnHistoryEntry[];
  history?: ReturnHistoryEntry[];
  order?: { id: string; orderCode: string; status: string } | null;
  shop?: {
    id: string;
    name: string;
    slug: string;
    /** Canonical return-destination fallback supplied by the backend. */
    address?: string | null;
    phone?: string | null;
  } | null;
  user?: { id: string; fullName: string; email: string } | null;
  refund?: {
    id: string;
    amount: string;
    status: string;
    holdDebited?: string;
    processedAt?: string | null;
  } | null;
}

export type RefundStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface Refund {
  id: string;
  returnId: string;
  orderId: string;
  paymentId: string;
  amount: string;
  holdDebited?: string;
  status: RefundStatus;
  reason: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
  order?: { id: string; orderCode: string; status: string } | null;
  return?: { id: string; status: string; reason: string } | null;
}

export const returnsApi = {
  create: (data: {
    orderId: string;
    items: { orderItemId: string; quantity: number }[];
    reason: string;
    evidenceUrls?: string[];
  }) =>
    authed<ShopReturn>('/returns', { method: 'POST', body: JSON.stringify(data) }),
  my: (params: { status?: string; page?: number; limit?: number } = {}) =>
    authed<Paged<ShopReturn>>(`/returns/my${toQuery(params as unknown as QueryParams)}`),
  get: (id: string) => authed<ShopReturn>(`/returns/${id}`),
  cancel: (id: string) =>
    authed<ShopReturn>(`/returns/${id}/cancel`, { method: 'PATCH', body: '{}' }),
  submitShipment: (id: string, data: { carrierName: string; trackingCode: string }) =>
    authed<ShopReturn>(`/returns/${id}/shipment`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
};

export const sellerReturnsApi = {
  list: (params: { status?: string; page?: number; limit?: number } = {}) =>
    authed<Paged<ShopReturn>>(`/seller/returns${toQuery(params as unknown as QueryParams)}`),
  get: (id: string) => authed<ShopReturn>(`/seller/returns/${id}`),
  approve: (id: string) =>
    authed<ShopReturn>(`/seller/returns/${id}/approve`, { method: 'PATCH', body: '{}' }),
  reject: (id: string) =>
    authed<ShopReturn>(`/seller/returns/${id}/reject`, { method: 'PATCH', body: '{}' }),
  cancel: (id: string) =>
    authed<ShopReturn>(`/seller/returns/${id}/cancel`, { method: 'PATCH', body: '{}' }),
  received: (id: string) =>
    authed<ShopReturn>(`/seller/returns/${id}/received`, { method: 'PATCH', body: '{}' }),
  confirmReceived: (id: string) =>
    authed<ShopReturn>(`/seller/returns/${id}/confirm-received`, { method: 'PATCH', body: '{}' }),
};

export const adminReturnsApi = {
  list: (params: { status?: string; shopId?: string; page?: number; limit?: number } = {}) =>
    authed<Paged<ShopReturn>>(`/admin/returns${toQuery(params as unknown as QueryParams)}`),
  get: (id: string) => authed<ShopReturn>(`/admin/returns/${id}`),
  complete: (id: string) =>
    authed<ShopReturn>(`/admin/returns/${id}/complete`, { method: 'PATCH', body: '{}' }),
};

export const adminRefundsApi = {
  list: (params: { status?: string; page?: number; limit?: number } = {}) =>
    authed<Paged<Refund>>(`/admin/refunds${toQuery(params as unknown as QueryParams)}`),
  get: (id: string) => authed<Refund>(`/admin/refunds/${id}`),
};

// ── Phase 9: Livestream realtime ──────────────────────────────────────

export type LivestreamStatus = "SCHEDULED" | "LIVE" | "ENDED";
export type LivestreamType = "SHOP" | "SUPER";

export interface Livestream {
  id: string;
  type: LivestreamType;
  shopId: string | null;
  title: string;
  description: string | null;
  status: LivestreamStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  shop?: { id: string; name: string; slug: string } | null;
  products?: { isPinned?: boolean; product: Product }[];
}
export const fiveStatsApi={
  getScheduledCount:()=>request<{count:number}>("/five-stats/scheduled"),
  getLiveCount:()=>request<{count:number}>("/five-stats"),
 };
export const livestreamsApi = {
  list: (params: { status?: string; type?: string; shopId?: string } = {}) =>
    request<Livestream[]>(`/livestreams${toQuery(params as unknown as QueryParams)}`),
  get: (id: string) => request<Livestream>(`/livestreams/${id}`),
  sellerCreate: (shopId: string, data: { title: string; description?: string; scheduledAt?: string }) =>
    authed<Livestream>(`/seller/shops/${shopId}/livestreams`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  sellerStart: (shopId: string, livestreamId: string) =>
    authed<Livestream>(`/seller/shops/${shopId}/livestreams/${livestreamId}/start`, {
      method: "PATCH",
      body: "{}",
    }),
  sellerEnd: (shopId: string, livestreamId: string) =>
    authed<Livestream>(`/seller/shops/${shopId}/livestreams/${livestreamId}/end`, {
      method: "PATCH",
      body: "{}",
    }),
  sellerAttachProduct: (shopId: string, livestreamId: string, productId: string) =>
    authed<{ id: string; productId: string; isPinned: boolean }>(
      `/seller/shops/${shopId}/livestreams/${livestreamId}/products/${productId}`,
      { method: "POST", body: "{}" },
    ),
  adminCreateSuper: (data: { title: string; description?: string; scheduledAt?: string }) =>
    authed<Livestream>("/admin/livestreams/super", { method: "POST", body: JSON.stringify(data) }),

  adminAttachProduct: (livestreamId: string, productId: string) =>
    authed<{ id: string; productId: string; isPinned: boolean }>(
      `/admin/livestreams/${livestreamId}/products/${productId}`,
      { method: "POST", body: "{}" },
    ),

  adminStart: (id: string) =>
    authed<Livestream>(`/admin/livestreams/${id}/start`, { method: "PATCH", body: "{}" }),

  adminEnd: (id: string) =>
    authed<Livestream>(`/admin/livestreams/${id}/end`, { method: "PATCH", body: "{}" }),
};

/** Admin-only seller-lives administration (Tabs inside Super Live page). */
export const adminLivestreamsApi = {
  list: (params: { status?: string; shopId?: string } = {}) =>
    authed<Livestream[]>(`/admin/livestreams${toQuery(params as unknown as QueryParams)}`),
  forceEnd: (id: string) =>
    authed<Livestream>(`/admin/livestreams/${id}/force-end`, { method: "PATCH", body: "{}" }),
};

export type LivestreamReportReason = "ADULT_OFFENSIVE" | "HATE_EXTREMISM" | "SCAM_PROHIBITED" | "OTHER";
export type LivestreamReportStatus = "PENDING" | "RESOLVED" | "DISMISSED";

export interface LivestreamReport {
  id: string;
  livestreamId: string;
  reporterId: string;
  reason: LivestreamReportReason;
  description: string | null;
  status: LivestreamReportStatus;
  createdAt: string;
  livestream?: {
    id: string;
    title: string;
    status: LivestreamStatus;
    shop: { id: string; name: string } | null;
  };
  reporter?: { email: string };
}

export const livestreamReportsApi = {
  create: (livestreamId: string, data: { reason: LivestreamReportReason; description?: string }) =>
    authed<LivestreamReport>(`/livestreams/${livestreamId}/reports`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  adminList: (status?: LivestreamReportStatus) =>
    authed<LivestreamReport[]>(`/admin/livestream-reports${toQuery({ status })}`),
  resolve: (id: string, action: "FORCE_END" | "DISMISS") =>
    authed<LivestreamReport>(`/admin/livestream-reports/${id}/resolve`, {
      method: "PATCH",
      body: JSON.stringify({ action }),
    }),
};

export type NotificationType = "ORDER" | "PROMO" | "SYSTEM";
export interface AppNotification {
  id: string;
  userId: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link: string;
  isRead: boolean;
  createdAt: string;
}

export type NotificationScope = "ALL" | "ORDER" | "PROMO";
export interface NotificationUnreadByScope {
  all: number;
  order: number;
  promo: number;
}
export interface NotificationsResponse {
  data: AppNotification[];
  unreadCount: number;
  unreadByScope: NotificationUnreadByScope;
}

export const notificationsApi = {
  list: () => authed<NotificationsResponse>("/notifications"),
  markRead: (id: string) =>
    authed<AppNotification>(`/notifications/${id}/read`, { method: "PATCH", body: "{}" }),
  markAllRead: (scope: NotificationScope = "ALL") =>
    authed<{ unreadCount: number; unreadByScope: NotificationUnreadByScope }>(
      `/notifications/read-all${toQuery({ scope })}`,
      { method: "PATCH", body: "{}" },
    ),
};

/** Phase 13 — RTMP→HLS streaming infrastructure (no migration, keys HMAC-derived). */
export const streamingApi = {
  getStatus: () =>
    request<{ configured: boolean; publishAuth: boolean; hlsBaseConfigured: boolean }>("/streaming/status"),
  getIngest: (livestreamId: string) =>
    authed<{
      livestreamId: string;
      streamName: string;
      streamKey: string;
      rtmpUrl: string;
      playbackUrl: string;
      configured: boolean;
    }>(`/streaming/ingest/${livestreamId}`),
};

export { API_URL };
