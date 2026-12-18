"use client";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useApi } from "@/components/hooks";
import { Badge, DataTable, ErrorBox, Skeleton, StatCard } from "@/components/ui";
import { fmtDate, inr } from "@/lib/api";
import { RiderForm } from "@/components/RiderForm";

export default function RiderDetail() {
  const { id } = useParams<{ id: string }>(); const router = useRouter();
  const { data: r, error, loading, reload } = useApi(`/riders/${id}`, 4000);
  const [edit, setEdit] = useState(false);
  if (loading) return <Skeleton h="h-64" />;
  if (error || !r) return <ErrorBox msg={error} retry={reload} />;
  const cols = [
    { key: "code", label: "Order", render: (o: any) => <Link className="text-indigo-600" href={`/admin/orders/${o.id}`}>{o.code}</Link> },
    { key: "customer_name", label: "Customer" }, { key: "total_amount", label: "Total", render: (o: any) => inr(o.total_amount) },
    { key: "status", label: "Status", render: (o: any) => <Badge v={o.status} /> }, { key: "eta", label: "ETA", render: (o: any) => fmtDate(o.eta) },
  ];
  return (
    <div className="space-y-4">
      <button onClick={() => router.back()} className="inline-flex items-center gap-1 text-sm text-slate-500"><ArrowLeft size={14} /> Back</button>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{r.name}</h1>{r.is_active ? <Badge v={r.availability} /> : <Badge v="INACTIVE" />}
        <button className="btn-ghost ml-auto" onClick={() => setEdit(true)}>Edit</button>
      </div>
      <div className="text-sm text-slate-500">{r.email} · {r.phone} · {r.vehicle_type} {r.vehicle_number} · Location {r.lat.toFixed(4)}, {r.lng.toFixed(4)}</div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <StatCard label="Active orders" value={r.active_orders} /><StatCard label="Completed" value={r.completed_deliveries} tone="text-emerald-600" />
        <StatCard label="Failed" value={r.failed_deliveries} tone="text-rose-600" /><StatCard label="Avg delivery (min)" value={r.avg_delivery_min} /><StatCard label="Rating" value={r.rating} />
      </div>
      <div><div className="mb-2 text-sm font-semibold">Current assignments</div><DataTable rows={r.current_orders} cols={cols} emptyText="No active assignments" /></div>
      <div><div className="mb-2 text-sm font-semibold">Recent finished orders</div><DataTable rows={r.recent_orders} cols={cols} emptyText="No history" /></div>
      {edit && <RiderForm rider={r} onClose={() => setEdit(false)} onDone={() => { setEdit(false); reload(); }} />}
    </div>
  );
}
