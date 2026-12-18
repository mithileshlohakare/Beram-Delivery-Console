"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Truck } from "lucide-react";
import { api, auth } from "@/lib/api";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const r = await api("/auth/login", { method: "POST", body: { email, password } });
      auth.save(r.access_token, r.user);
      router.replace(r.user.role === "ADMIN" ? "/admin/dashboard" : "/rider/dashboard");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const fill = (e: string, p: string) => { setEmail(e); setPassword(p); };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-2 text-xl font-bold text-indigo-700"><Truck /> BERAM Console</div>
        <div><label className="label">Email</label><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><label className="label">Password</label><input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {err && <div className="rounded-lg bg-rose-50 p-2 text-sm text-rose-700">{err}</div>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <div className="border-t pt-3 text-xs text-slate-500">
          Demo accounts:
          <div className="mt-1 flex gap-2">
            <button type="button" className="btn-ghost !py-1 text-xs" onClick={() => fill("admin@beram.demo", "Admin@123")}>Admin</button>
            <button type="button" className="btn-ghost !py-1 text-xs" onClick={() => fill("rider1@beram.demo", "Rider@123")}>Rider</button>
          </div>
        </div>
      </form>
    </div>
  );
}
