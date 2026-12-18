"use client";
import Link from "next/link";
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, Legend } from "recharts";
import { useApi } from "@/components/hooks";
import { Badge, DataTable, ErrorBox, Skeleton, StatCard, STATUS_HEX } from "@/components/ui";
import { fmtDate, inr } from "@/lib/api";

export default function Dashboard() {
  const { data: d, error, loading, reload } = useApi("/admin/dashboard", 4000); // polls so simulation is visible live
  if (loading) return <div className="grid gap-4 md:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} />)}</div>;
  if (error || !d) return <ErrorBox msg={error} retry={reload} />;
  const c = d.cards;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Overview</h1>
        <Link href="/admin/settings" className="text-sm">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${d.simulation.running ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
            Simulation {d.simulation.running ? `running · tick ${d.simulation.ticks}` : "stopped"}
          </span>
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Total orders" value={c.total_orders} />
        <StatCard label="Pending" value={c.pending_orders} tone="text-amber-600" />
        <StatCard label="Active deliveries" value={c.active_deliveries} tone="text-blue-600" />
        <StatCard label="Completed" value={c.completed_deliveries} tone="text-emerald-600" />
        <StatCard label="Available riders" value={c.available_riders} tone="text-emerald-600" />
        <StatCard label="Busy riders" value={c.busy_riders} tone="text-amber-600" />
        <StatCard label="Offline riders" value={c.offline_riders} />
        <StatCard label="Failed" value={c.failed_deliveries} tone="text-rose-600" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2">
          <div className="mb-2 text-sm font-semibold">Order trend (14 days)</div>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={d.order_trend}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tickFormatter={(v) => v.slice(5)} fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Legend />
              <Line dataKey="orders" stroke="#6366f1" strokeWidth={2} dot={false} /><Line dataKey="delivered" stroke="#10b981" strokeWidth={2} dot={false} /></LineChart>
          </ResponsiveContainer>
        </div>
        <div className="card p-4">
          <div className="mb-2 text-sm font-semibold">Status distribution</div>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart><Pie data={d.status_distribution} dataKey="count" nameKey="status" innerRadius={50} outerRadius={85}>
              {d.status_distribution.map((s: any) => <Cell key={s.status} fill={STATUS_HEX[s.status]} />)}</Pie><Tooltip /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <div className="mb-2 text-sm font-semibold">Top riders (completed)</div>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={d.rider_performance} layout="vertical"><XAxis type="number" fontSize={11} /><YAxis type="category" dataKey="name" width={90} fontSize={11} /><Tooltip />
              <Bar dataKey="completed" fill="#6366f1" radius={4} /></BarChart>
          </ResponsiveContainer>
        </div>
        <div className="lg:col-span-2">
          <div className="mb-2 text-sm font-semibold">Recent orders</div>
          <DataTable rows={d.recent_orders} cols={[
            { key: "code", label: "Order", render: (o: any) => <Link href={`/admin/orders/${o.id}`} className="font-medium text-indigo-600">{o.code}</Link> },
            { key: "customer_name", label: "Customer" }, { key: "store_name", label: "Store" },
            { key: "total_amount", label: "Total", render: (o: any) => inr(o.total_amount) },
            { key: "status", label: "Status", render: (o: any) => <Badge v={o.status} /> },
            { key: "created_at", label: "Created", render: (o: any) => fmtDate(o.created_at) },
          ]} />
        </div>
      </div>
    </div>
  );
}
