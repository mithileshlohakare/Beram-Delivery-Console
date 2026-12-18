"use client";
import { useState } from "react";
import { Field, Modal, useToast } from "@/components/ui";
import { api } from "@/lib/api";

export function RiderForm({ rider, onClose, onDone }: { rider?: any; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: rider?.name || "", email: rider?.email || "", phone: rider?.phone || "", password: "", vehicle_type: rider?.vehicle_type || "BIKE",
    vehicle_number: rider?.vehicle_number || "", availability: rider?.availability || "AVAILABLE", lat: rider?.lat ?? 21.1458, lng: rider?.lng ?? 79.0882 });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const body = { ...f, lat: +f.lat, lng: +f.lng, password: f.password || undefined };
      await api(rider ? `/riders/${rider.id}` : "/riders", { method: rider ? "PUT" : "POST", body });
      toast(rider ? "Rider updated" : "Rider created"); onDone();
    } catch (e: any) { toast(e.message, "err"); }
  }
  return (
    <Modal title={rider ? "Edit rider" : "Add rider"} onClose={onClose}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="Name"><input required minLength={2} className="input" value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Email"><input required type="email" className="input" value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <Field label="Phone"><input required pattern="\+?[0-9]{10,13}" className="input" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
        <Field label={rider ? "New password (optional)" : "Password"}><input type="password" minLength={6} required={!rider} className="input" value={f.password} onChange={(e) => set("password", e.target.value)} /></Field>
        <Field label="Vehicle type"><select className="input" value={f.vehicle_type} onChange={(e) => set("vehicle_type", e.target.value)}><option>BIKE</option><option>SCOOTER</option><option>BICYCLE</option><option>EV</option></select></Field>
        <Field label="Vehicle number"><input required minLength={4} className="input" value={f.vehicle_number} onChange={(e) => set("vehicle_number", e.target.value)} /></Field>
        <Field label="Availability"><select className="input" value={f.availability} onChange={(e) => set("availability", e.target.value)}><option>AVAILABLE</option><option>OFFLINE</option></select></Field>
        <div />
        <Field label="Latitude"><input type="number" step="any" className="input" value={f.lat} onChange={(e) => set("lat", e.target.value)} /></Field>
        <Field label="Longitude"><input type="number" step="any" className="input" value={f.lng} onChange={(e) => set("lng", e.target.value)} /></Field>
        <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}
