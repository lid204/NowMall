function read(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remove(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage can be blocked by browser privacy or sandbox policies.
  }
}

const ACCESS_KEY = "nowmall_access_token";
const REFRESH_KEY = "nowmall_refresh_token";

export const authStorage = {
  getAccessToken(): string | null {
    return read(ACCESS_KEY);
  },

  getRefreshToken(): string | null {
    return read(REFRESH_KEY);
  },

  setTokens(accessToken: string, refreshToken: string): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(ACCESS_KEY, accessToken);
      window.localStorage.setItem(REFRESH_KEY, refreshToken);
    } catch {
      // Avoid leaving a partial token pair behind when the second write fails.
      remove(ACCESS_KEY);
      remove(REFRESH_KEY);
      throw new Error("Trình duyệt không cho phép lưu phiên đăng nhập.");
    }
  },

  clear(): void {
    remove(ACCESS_KEY);
    remove(REFRESH_KEY);
  },

  hasTokens(): boolean {
    return this.getAccessToken() !== null && this.getRefreshToken() !== null;
  },
};
