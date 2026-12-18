"use client";
import Link from "next/link";
import { useApi } from "@/components/hooks";
import { Badge, ErrorBox, Skeleton, StatCard, useToast } from "@/components/ui";
import { api, fmtDate, inr } from "@/lib/api";
import { NEXT_ACTION } from "@/components/rider";

export default function RiderDashboard() {
  const toast = useToast();
  const { data: d, error, loading, reload } = useApi("/rider/dashboard", 3000);
  if (loading) return <Skeleton h="h-64" />;
  if (error || !d) return <ErrorBox msg={error} retry={reload} />;
  async function go(o: any) {
    const a = NEXT_ACTION[o.status]; if (!a) return;
    try { await api(a.path(o.id), { method: "POST", body: a.body }); toast(a.toast); reload(); } catch (e: any) { toast(e.message, "err"); }
  }
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3"><h1 className="text-xl font-semibold">Hello, {d.rider.name}</h1><Badge v={d.rider.availability} /></div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <StatCard label="Active" value={d.stats.active} tone="text-blue-600" /><StatCard label="Delivered today" value={d.delivered_today} tone="text-emerald-600" />
        <StatCard label="Total completed" value={d.stats.completed} /><StatCard label="Avg time (min)" value={d.stats.avg_delivery_min} /><StatCard label="Rating" value={d.stats.rating} />
      </div>
      <div><div className="mb-2 text-sm font-semibold">Current deliveries</div>
        {d.active_orders.length === 0 && <div className="card p-8 text-center text-sm text-slate-400">No active deliveries. Waiting for assignments…</div>}
        <div className="grid gap-4 md:grid-cols-2">
          {d.active_orders.map((o: any) => (
            <div key={o.id} className="card space-y-2 p-4 text-sm">
              <div className="flex items-center justify-between"><Link href={`/rider/orders/${o.id}`} className="font-semibold text-indigo-600">{o.code}</Link><Badge v={o.status} /></div>
              <div>{o.customer_name} · {o.customer_phone}</div><div className="text-slate-500">{o.address}</div>
              <div className="text-xs text-slate-500">Pickup: {o.store_name} · ETA {fmtDate(o.eta)} · {inr(o.total_amount)} ({o.payment_status})</div>
              {NEXT_ACTION[o.status] && <button className="btn-primary w-full" onClick={() => go(o)}>{NEXT_ACTION[o.status].label}</button>}
            </div>))}
        </div>
      </div>
    </div>
  );
}
