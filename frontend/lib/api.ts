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

export { API_URL };
