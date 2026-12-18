"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useApi } from "@/components/hooks";
import { Badge, Confirm, DataTable, ErrorBox, useToast } from "@/components/ui";
import { api, qs } from "@/lib/api";
import { RiderForm } from "@/components/RiderForm";

export default function Riders() {
  const router = useRouter(); const toast = useToast();
  const [search, setSearch] = useState(""); const [availability, setAv] = useState(""); const [page, setPage] = useState(1); const [sort, setSort] = useState("id");
  const [open, setOpen] = useState(false); const [disable, setDisable] = useState<any>(null);
  const { data, error, loading, reload } = useApi(`/riders?${qs({ search, availability, page, sort, page_size: 10 })}`, 5000);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Riders</h1>
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> Add rider</button></div>
      <div className="flex gap-2">
        <input className="input w-64" placeholder="Search name, email, vehicle" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input w-40" value={availability} onChange={(e) => { setAv(e.target.value); setPage(1); }}>
          <option value="">All</option><option>AVAILABLE</option><option>BUSY</option><option>OFFLINE</option></select>
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <DataTable rows={data?.items || []} loading={loading} total={data?.total} page={page} pageSize={10} onPage={setPage} sort={sort} onSort={setSort}
        onRow={(r: any) => router.push(`/admin/riders/${r.id}`)}
        cols={[
          { key: "name", label: "Name", sortable: true, render: (r: any) => <span className="font-medium">{r.name}</span> },
          { key: "vehicle", label: "Vehicle", render: (r: any) => `${r.vehicle_type} · ${r.vehicle_number}` },
          { key: "availability", label: "Availability", render: (r: any) => r.is_active ? <Badge v={r.availability} /> : <Badge v="INACTIVE" /> },
          { key: "active_orders", label: "Active", sortable: true }, { key: "completed_deliveries", label: "Completed", sortable: true },
          { key: "avg_delivery_min", label: "Avg min", sortable: true }, { key: "rating", label: "Rating", sortable: true },
          { key: "act", label: "", render: (r: any) => r.is_active && <button className="text-xs text-rose-600" onClick={(e) => { e.stopPropagation(); setDisable(r); }}>Disable</button> },
        ]} />
      {open && <RiderForm onClose={() => setOpen(false)} onDone={() => { setOpen(false); reload(); }} />}
      {disable && <Confirm title="Disable rider?" text={`${disable.name} will be set offline and unable to log in.`} onNo={() => setDisable(null)}
        onYes={async () => { try { await api(`/riders/${disable.id}`, { method: "DELETE" }); toast("Rider disabled"); reload(); } catch (e: any) { toast(e.message, "err"); } setDisable(null); }} />}
    </div>
  );
}
