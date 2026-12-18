"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useApi } from "@/components/hooks";
import { Badge, Confirm, ErrorBox, Skeleton, useToast } from "@/components/ui";
import { api, fmtDate, inr } from "@/lib/api";
import { NEXT_ACTION } from "@/components/rider";

export default function RiderOrder() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const toast = useToast();
  const { data: o, error, loading, setData, reload } = useApi(`/rider/orders/${id}`, 4000);
  const [fail, setFail] = useState(false);
  if (loading) return <Skeleton h="h-64" />;
  if (error || !o) return <ErrorBox msg={error} retry={reload} />;
  async function call(path: string, body: any, msg: string) {
    try { setData(await api(path, { method: "POST", body })); toast(msg); } catch (e: any) { toast(e.message, "err"); reload(); }
  }
  const a = NEXT_ACTION[o.status];
  return (
    <div className="max-w-2xl space-y-4">
      <button onClick={() => router.back()} className="inline-flex items-center gap-1 text-sm text-slate-500"><ArrowLeft size={14} /> Back</button>
      <div className="flex items-center gap-3"><h1 className="text-xl font-semibold">{o.code}</h1><Badge v={o.status} /></div>
      <div className="card space-y-1 p-4 text-sm">
        <div><b>{o.customer_name}</b> · {o.customer_phone}</div><div>{o.address}</div>
        <div className="text-slate-500">Pickup from {o.store_name} · ETA {fmtDate(o.eta)}</div>
        <div className="text-slate-500">Collect: {o.payment_status === "PAID" ? "Already paid" : inr(o.total_amount)}</div>
        <ul className="mt-2 list-disc pl-5">{o.items.map((i: any, k: number) => <li key={k}>{i.qty} × {i.name}</li>)}</ul>
      </div>
      <div className="flex gap-2">
        {a && <button className="btn-primary flex-1" onClick={() => call(a.path(o.id), a.body, a.toast)}>{a.label}</button>}
        {o.allowed_next.includes("FAILED") && <button className="btn-danger" onClick={() => setFail(true)}>Delivery failed</button>}
      </div>
      <div className="card p-4 text-sm"><div className="mb-2 font-semibold">Timeline</div>
        {o.history.map((h: any, k: number) => <div key={k} className="flex justify-between py-1"><Badge v={h.to_status} /><span className="text-xs text-slate-500">{h.changed_by} · {fmtDate(h.created_at)}</span></div>)}</div>
      {fail && <Confirm title="Mark delivery as failed?" text="Use this if the customer is unreachable or the order cannot be delivered." onNo={() => setFail(false)}
        onYes={() => { setFail(false); call(`/rider/orders/${o.id}/status`, { status: "FAILED", note: "Reported by rider" }, "Marked failed"); }} />}
    </div>
  );
}
