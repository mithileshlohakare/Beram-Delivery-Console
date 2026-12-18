"use client";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Zap } from "lucide-react";
import { useApi } from "@/components/hooks";
import { Badge, Confirm, ErrorBox, Modal, Skeleton, useToast } from "@/components/ui";
import { api, fmtDate, inr } from "@/lib/api";

export default function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { data: o, error, loading, setData, reload } = useApi(`/orders/${id}`, 4000);
  const { data: riders } = useApi("/riders?page_size=100");
  const [pick, setPick] = useState(false); const [riderId, setRiderId] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);

  async function act(path: string, body?: any, msg = "Done") {
    try {
      const r = await api(path, { method: "POST", body });
      setData(r.order || r); toast(msg);
      if (r.rider) toast(`Rider: ${r.rider.name} (score ${r.score}, ${r.distance_km} km)`);
    } catch (e: any) { toast(e.message, "err"); reload(); }
  }
  if (loading) return <Skeleton h="h-64" />;
  if (error || !o) return <ErrorBox msg={error} retry={reload} />;
  const canAssign = o.status === "PENDING", canReassign = ["ASSIGNED", "ACCEPTED"].includes(o.status);
  const eligible = (riders?.items || []).filter((r: any) => r.is_active && r.availability !== "OFFLINE" && r.id !== o.rider_id);

  return (
    <div className="space-y-4">
      <Link href="/admin/orders" className="inline-flex items-center gap-1 text-sm text-slate-500"><ArrowLeft size={14} /> Orders</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{o.code}</h1><Badge v={o.status} /><Badge v={o.payment_status} />
      </div>
      <div className="flex flex-wrap gap-2">
        {canAssign && <button className="btn-primary" onClick={() => act(`/orders/${id}/auto-assign`, undefined, "Rider auto-assigned")}><Zap size={16} /> Auto-assign</button>}
        {(canAssign || canReassign) && <button className="btn-ghost" onClick={() => setPick(true)}>{canAssign ? "Assign manually" : "Reassign"}</button>}
        {canReassign && <button className="btn-ghost" onClick={() => act(`/orders/${id}/reassign`, {}, "Reassigned automatically")}>Auto-reassign</button>}
        {o.allowed_next.filter((s: string) => !["CANCELLED"].includes(s) || true).map((s: string) => (
          <button key={s} className={["CANCELLED", "FAILED"].includes(s) ? "btn-danger" : "btn-ghost"}
            onClick={() => (["CANCELLED", "FAILED"].includes(s) ? setConfirm(s) : act(`/orders/${id}/status`, { status: s }, `Status: ${s}`))}>
            Mark {s.replace("_", " ").toLowerCase()}</button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card space-y-1 p-4 text-sm">
          <div className="mb-2 font-semibold">Details</div>
          <Row k="Store" v={o.store_name} /><Row k="Customer" v={`${o.customer_name} · ${o.customer_phone}`} /><Row k="Address" v={o.address} />
          <Row k="Coordinates" v={`${o.lat.toFixed(4)}, ${o.lng.toFixed(4)}`} /><Row k="Total" v={inr(o.total_amount)} />
          <Row k="Rider" v={o.rider_name ? <Link className="text-indigo-600" href={`/admin/riders/${o.rider_id}`}>{o.rider_name}</Link> : "Unassigned"} />
          <Row k="Rider location" v={o.rider ? `${o.rider.lat.toFixed(4)}, ${o.rider.lng.toFixed(4)}` : "—"} />
          <Row k="ETA" v={fmtDate(o.eta)} /><Row k="Created" v={fmtDate(o.created_at)} /><Row k="Updated" v={fmtDate(o.updated_at)} />
        </div>
        <div className="card p-4 text-sm">
          <div className="mb-2 font-semibold">Items</div>
          {o.items.map((i: any, k: number) => <div key={k} className="flex justify-between border-b border-slate-100 py-1"><span>{i.qty} × {i.name}</span><span>{inr(i.qty * i.price)}</span></div>)}
          <div className="mb-2 mt-5 font-semibold">Assignment history</div>
          {o.assignments.length === 0 && <div className="text-slate-400">No assignments yet</div>}
          {o.assignments.map((a: any, k: number) => (
            <div key={k} className="border-b border-slate-100 py-1">
              <span className="font-medium">{a.rider_name}</span> <span className="text-xs text-slate-500">{a.method}{a.is_current ? " · current" : ""}</span>
              <div className="text-xs text-slate-400">score {a.score ?? "—"} · {a.distance_km ?? "—"} km · {fmtDate(a.created_at)}</div>
            </div>))}
        </div>
        <div className="card p-4 text-sm">
          <div className="mb-2 font-semibold">Status timeline</div>
          <ol className="space-y-3 border-l-2 border-slate-200 pl-4">
            {o.history.map((h: any, k: number) => (
              <li key={k}><Badge v={h.to_status} /><div className="mt-0.5 text-xs text-slate-500">{h.changed_by} · {fmtDate(h.created_at)}</div>{h.note && h.note !== "seed" && <div className="text-xs text-slate-400">{h.note}</div>}</li>))}
          </ol>
        </div>
      </div>
      {pick && (
        <Modal title={canAssign ? "Assign rider" : "Reassign rider"} onClose={() => setPick(false)}>
          <select className="input mb-4" value={riderId} onChange={(e) => setRiderId(e.target.value)}>
            <option value="">Select rider…</option>
            {eligible.map((r: any) => <option key={r.id} value={r.id}>{r.name} · {r.availability} · {r.active_orders} active</option>)}
          </select>
          <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={() => setPick(false)}>Cancel</button>
            <button className="btn-primary" disabled={!riderId} onClick={async () => { await act(canAssign ? `/orders/${id}/assign` : `/orders/${id}/reassign`, { rider_id: +riderId }, "Rider assigned"); setPick(false); }}>Assign</button></div>
        </Modal>)}
      {confirm && <Confirm title={`Mark order ${confirm.toLowerCase()}?`} text="This cannot be undone." onNo={() => setConfirm(null)}
        onYes={() => { act(`/orders/${id}/status`, { status: confirm }, `Order ${confirm.toLowerCase()}`); setConfirm(null); }} />}
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex justify-between gap-4"><span className="text-slate-500">{k}</span><span className="text-right">{v}</span></div>;
