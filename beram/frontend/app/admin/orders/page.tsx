"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { useApi } from "@/components/hooks";
import { Badge, DataTable, ErrorBox, Field, Modal, useToast } from "@/components/ui";
import { api, fmtDate, inr, qs } from "@/lib/api";

const STATUSES = ["PENDING", "ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "CANCELLED", "FAILED"];

export default function Orders() {
  const router = useRouter();
  const [search, setSearch] = useState(""); const [q, setQ] = useState("");
  const [status, setStatus] = useState(""); const [page, setPage] = useState(1); const [sort, setSort] = useState("-created_at");
  const [open, setOpen] = useState(false);
  const { data, error, loading, reload } = useApi(`/orders?${qs({ search: q, status, page, sort, page_size: 15 })}`, 5000);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Orders</h1>
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> New order</button>
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setQ(search); setPage(1); }}>
        <div className="relative"><Search size={14} className="absolute left-3 top-3 text-slate-400" />
          <input className="input !pl-8 w-64" placeholder="Search name, phone, address, ID" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <select className="input w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <button className="btn-ghost">Search</button>
      </form>
      {error && <ErrorBox msg={error} retry={reload} />}
      <DataTable rows={data?.items || []} loading={loading} total={data?.total} page={page} pageSize={15} onPage={setPage} sort={sort} onSort={setSort}
        onRow={(o: any) => router.push(`/admin/orders/${o.id}`)}
        cols={[
          { key: "id", label: "Order", sortable: true, render: (o: any) => <span className="font-medium">{o.code}</span> },
          { key: "customer_name", label: "Customer", sortable: true }, { key: "store_name", label: "Store" },
          { key: "rider_name", label: "Rider", render: (o: any) => o.rider_name || <span className="text-slate-400">Unassigned</span> },
          { key: "total_amount", label: "Total", sortable: true, render: (o: any) => inr(o.total_amount) },
          { key: "payment_status", label: "Payment", render: (o: any) => <Badge v={o.payment_status} /> },
          { key: "status", label: "Status", sortable: true, render: (o: any) => <Badge v={o.status} /> },
          { key: "created_at", label: "Created", sortable: true, render: (o: any) => fmtDate(o.created_at) },
        ]} />
      {open && <NewOrder onClose={() => setOpen(false)} onDone={() => { setOpen(false); reload(); }} />}
    </div>
  );
}

function NewOrder({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const { data: stores } = useApi("/stores?active=true&page_size=100");
  const [f, setF] = useState({ store_id: "", customer_name: "", customer_phone: "", address: "", lat: "21.1458", lng: "79.0882", payment_status: "UNPAID", auto_assign: true });
  const [items, setItems] = useState([{ name: "", qty: 1, price: 100 }]);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await api("/orders", { method: "POST", body: { ...f, store_id: +f.store_id, lat: +f.lat, lng: +f.lng, items: items.map((i) => ({ ...i, qty: +i.qty, price: +i.price })) } });
      toast("Order created"); onDone();
    } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  }
  return (
    <Modal title="New order" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Store"><select required className="input" value={f.store_id} onChange={(e) => set("store_id", e.target.value)}>
            <option value="">Select…</option>{stores?.items.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Payment"><select className="input" value={f.payment_status} onChange={(e) => set("payment_status", e.target.value)}><option>UNPAID</option><option>PAID</option></select></Field>
          <Field label="Customer name"><input required minLength={2} className="input" value={f.customer_name} onChange={(e) => set("customer_name", e.target.value)} /></Field>
          <Field label="Phone"><input required pattern="\+?[0-9]{10,13}" title="10-13 digits" className="input" value={f.customer_phone} onChange={(e) => set("customer_phone", e.target.value)} /></Field>
        </div>
        <Field label="Delivery address"><input required minLength={5} className="input" value={f.address} onChange={(e) => set("address", e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude"><input required type="number" step="any" className="input" value={f.lat} onChange={(e) => set("lat", e.target.value)} /></Field>
          <Field label="Longitude"><input required type="number" step="any" className="input" value={f.lng} onChange={(e) => set("lng", e.target.value)} /></Field>
        </div>
        <div className="space-y-2"><label className="label">Items</label>
          {items.map((it, i) => (
            <div key={i} className="flex gap-2">
              <input required placeholder="Item" className="input" value={it.name} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
              <input required type="number" min={1} className="input w-20" value={it.qty} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, qty: +e.target.value } : x))} />
              <input required type="number" min={1} className="input w-28" value={it.price} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, price: +e.target.value } : x))} />
              {items.length > 1 && <button type="button" className="btn-ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button>}
            </div>))}
          <button type="button" className="btn-ghost" onClick={() => setItems([...items, { name: "", qty: 1, price: 100 }])}>+ Add item</button>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.auto_assign} onChange={(e) => set("auto_assign", e.target.checked)} /> Auto-assign nearest rider</label>
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>Create</button></div>
      </form>
    </Modal>
  );
}
