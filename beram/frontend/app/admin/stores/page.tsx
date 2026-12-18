"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useApi } from "@/components/hooks";
import { Badge, Confirm, DataTable, ErrorBox, Field, Modal, useToast } from "@/components/ui";
import { api } from "@/lib/api";

export default function Stores() {
  const toast = useToast();
  const [page, setPage] = useState(1); const [edit, setEdit] = useState<any>(null); const [del, setDel] = useState<any>(null);
  const { data, error, loading, reload } = useApi(`/stores?page=${page}&page_size=10`);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Stores</h1>
        <button className="btn-primary" onClick={() => setEdit({})}><Plus size={16} /> Add store</button></div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <DataTable rows={data?.items || []} loading={loading} total={data?.total} page={page} pageSize={10} onPage={setPage}
        cols={[
          { key: "name", label: "Store", render: (s: any) => <span className="font-medium">{s.name}</span> }, { key: "address", label: "Address" },
          { key: "loc", label: "Location", render: (s: any) => `${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}` }, { key: "phone", label: "Contact" },
          { key: "is_active", label: "Status", render: (s: any) => <Badge v={s.is_active ? "ACTIVE" : "INACTIVE"} /> },
          { key: "act", label: "", render: (s: any) => (<div className="flex gap-3 text-xs">
            <button className="text-indigo-600" onClick={() => setEdit(s)}>Edit</button>
            {s.is_active && <button className="text-rose-600" onClick={() => setDel(s)}>Deactivate</button>}</div>) },
        ]} />
      {edit && <StoreForm store={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
      {del && <Confirm title="Deactivate store?" text={`${del.name} will no longer accept new orders. Existing orders are kept.`} onNo={() => setDel(null)}
        onYes={async () => { try { await api(`/stores/${del.id}`, { method: "DELETE" }); toast("Store deactivated"); reload(); } catch (e: any) { toast(e.message, "err"); } setDel(null); }} />}
    </div>
  );
}
function StoreForm({ store, onClose, onDone }: { store: any; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: store.name || "", address: store.address || "", lat: store.lat ?? 21.1458, lng: store.lng ?? 79.0882, phone: store.phone || "", is_active: store.is_active ?? true });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try { await api(store.id ? `/stores/${store.id}` : "/stores", { method: store.id ? "PUT" : "POST", body: { ...f, lat: +f.lat, lng: +f.lng } }); toast("Store saved"); onDone(); }
    catch (e: any) { toast(e.message, "err"); }
  }
  return (
    <Modal title={store.id ? "Edit store" : "Add store"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Name"><input required minLength={2} className="input" value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Address"><input required minLength={3} className="input" value={f.address} onChange={(e) => set("address", e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude"><input required type="number" step="any" className="input" value={f.lat} onChange={(e) => set("lat", e.target.value)} /></Field>
          <Field label="Longitude"><input required type="number" step="any" className="input" value={f.lng} onChange={(e) => set("lng", e.target.value)} /></Field>
        </div>
        <Field label="Contact number"><input required pattern="\+?[0-9]{10,13}" className="input" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => set("is_active", e.target.checked)} /> Operating (active)</label>
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}
