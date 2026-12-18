export const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export type User = { id: number; name: string; email: string; role: "ADMIN" | "RIDER" };

export const auth = {
  token: () => (typeof window === "undefined" ? null : localStorage.getItem("token")),
  user: (): User | null => {
    if (typeof window === "undefined") return null;
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch { return null; }
  },
  save: (token: string, user: User) => { localStorage.setItem("token", token); localStorage.setItem("user", JSON.stringify(user)); },
  clear: () => { localStorage.removeItem("token"); localStorage.removeItem("user"); },
};

export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }

export async function api<T = any>(path: string, opts: { method?: string; body?: any } = {}): Promise<T> {
  const res = await fetch(`${API}/api${path}`, {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json", ...(auth.token() ? { Authorization: `Bearer ${auth.token()}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data: any = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/login")) { auth.clear(); window.location.href = "/login"; }
    throw new ApiError(data?.error?.message || data?.detail || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const qs = (o: Record<string, any>) =>
  Object.entries(o).filter(([, v]) => v !== "" && v !== undefined && v !== null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

export const fmtDate = (s?: string | null) => (s ? new Date(s + (s.endsWith("Z") ? "" : "Z")).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
