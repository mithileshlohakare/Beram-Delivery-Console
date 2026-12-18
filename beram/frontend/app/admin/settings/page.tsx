"use client";
import { useEffect, useState } from "react";
import { useApi } from "@/components/hooks";
import { ErrorBox, Field, Skeleton, useToast } from "@/components/ui";
import { api } from "@/lib/api";

export default function Settings() {
  const toast = useToast();
  const { data: cfg, error, loading, reload } = useApi("/admin/settings");
  const { data: sim, reload: reloadSim } = useApi("/simulation/status", 2000);
  const [f, setF] = useState<any>(null); const [interval, setInterval_] = useState(3); const [auto, setAuto] = useState(true);
  useEffect(() => { if (cfg) setF(cfg); }, [cfg]);
  if (loading || !f) return <Skeleton h="h-64" />;
  if (error) return <ErrorBox msg={error} retry={reload} />;
  const num = (k: string, step = "0.1") => (
    <Field label={k}><input type="number" step={step} min={0} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: +e.target.value })} /></Field>);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try { await api("/admin/settings", { method: "PUT", body: f }); toast("Assignment settings saved"); } catch (e: any) { toast(e.message, "err"); }
  }
  async function simCall(path: string, body?: any) {
    try { await api(`/simulation/${path}`, { method: "POST", body }); reloadSim(); toast(`Simulation ${path}ed`.replace("stoped", "stopped")); } catch (e: any) { toast(e.message, "err"); }
  }
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-semibold">Settings</h1>
      <form onSubmit={save} className="card space-y-3 p-5">
        <div className="font-semibold">Auto-assignment scoring</div>
        <p className="text-xs text-slate-500">score = w_distance × km(rider→store) + w_load × active orders + w_busy (if BUSY). Lowest score wins. Riders at the active-order limit or OFFLINE are excluded.</p>
        <div className="grid grid-cols-2 gap-3">{num("w_distance")}{num("w_load")}{num("w_busy")}{num("max_active_orders", "1")}</div>
        <button className="btn-primary">Save</button>
      </form>
      <div className="card space-y-3 p-5">
        <div className="flex items-center justify-between"><div className="font-semibold">Rider simulation</div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${sim?.running ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{sim?.running ? `Running · ${sim.ticks} ticks` : "Stopped"}</span></div>
        <p className="text-xs text-slate-500">A backend thread assigns pending orders and moves riders store → customer, advancing order statuses each tick.</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Interval (seconds)"><input type="number" min={0.5} step={0.5} className="input w-32" value={interval} onChange={(e) => setInterval_(+e.target.value)} /></Field>
          <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-assign pending</label>
          <button className="btn-primary" disabled={sim?.running} onClick={() => simCall("start", { interval_seconds: interval, auto_assign: auto })}>Start</button>
          <button className="btn-danger" disabled={!sim?.running} onClick={() => simCall("stop")}>Stop</button>
        </div>
        {sim?.last_tick && Object.keys(sim.last_tick).length > 0 && <div className="text-xs text-slate-500">Last tick: {JSON.stringify(sim.last_tick)}</div>}
      </div>
    </div>
  );
}
