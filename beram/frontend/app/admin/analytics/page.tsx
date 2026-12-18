"use client";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, AreaChart, Area, Legend } from "recharts";
import { useApi } from "@/components/hooks";
import { ErrorBox, Skeleton, StatCard } from "@/components/ui";

export default function Analytics() {
  const { data: d, error, loading, reload } = useApi("/admin/analytics");
  if (loading) return <Skeleton h="h-80" />;
  if (error || !d) return <ErrorBox msg={error} retry={reload} />;
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Analytics</h1>
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Delivery rate" value={`${d.summary.delivery_rate}%`} tone="text-emerald-600" />
        <StatCard label="Failure / cancel rate" value={`${d.summary.failure_rate}%`} tone="text-rose-600" />
        <StatCard label="Avg delivery time" value={`${d.summary.avg_delivery_min} min`} />
      </div>
      <div className="card p-4"><div className="mb-2 text-sm font-semibold">Orders & delivered revenue per day</div>
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={d.daily}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="date" tickFormatter={(v) => v.slice(5)} fontSize={11} />
            <YAxis yAxisId="l" fontSize={11} /><YAxis yAxisId="r" orientation="right" fontSize={11} /><Tooltip /><Legend />
            <Area yAxisId="l" dataKey="orders" stroke="#6366f1" fill="#c7d2fe" /><Area yAxisId="r" dataKey="revenue" stroke="#10b981" fill="#a7f3d0" /></AreaChart>
        </ResponsiveContainer></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4"><div className="mb-2 text-sm font-semibold">Orders by store</div>
          <ResponsiveContainer width="100%" height={260}><BarChart data={d.by_store}><XAxis dataKey="store" fontSize={10} /><YAxis fontSize={11} /><Tooltip /><Bar dataKey="orders" fill="#6366f1" radius={4} /></BarChart></ResponsiveContainer></div>
        <div className="card p-4"><div className="mb-2 text-sm font-semibold">Rider performance</div>
          <ResponsiveContainer width="100%" height={260}><BarChart data={d.rider_performance}><XAxis dataKey="name" fontSize={10} /><YAxis fontSize={11} /><Tooltip /><Legend />
            <Bar dataKey="completed" fill="#10b981" radius={4} /><Bar dataKey="avg_min" name="avg min" fill="#f59e0b" radius={4} /></BarChart></ResponsiveContainer></div>
      </div>
    </div>
  );
}
