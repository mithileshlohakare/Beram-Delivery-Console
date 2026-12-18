"use client";
import React, { createContext, useCallback, useContext, useState } from "react";
import { X, ChevronLeft, ChevronRight, ArrowUpDown } from "lucide-react";

const COLORS: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800", ASSIGNED: "bg-sky-100 text-sky-800", ACCEPTED: "bg-indigo-100 text-indigo-800",
  PICKED_UP: "bg-violet-100 text-violet-800", IN_TRANSIT: "bg-blue-100 text-blue-800", DELIVERED: "bg-emerald-100 text-emerald-800",
  CANCELLED: "bg-slate-200 text-slate-700", FAILED: "bg-rose-100 text-rose-800",
  AVAILABLE: "bg-emerald-100 text-emerald-800", BUSY: "bg-amber-100 text-amber-800", OFFLINE: "bg-slate-200 text-slate-700",
  PAID: "bg-emerald-100 text-emerald-800", UNPAID: "bg-amber-100 text-amber-800", REFUNDED: "bg-slate-200 text-slate-700",
  ACTIVE: "bg-emerald-100 text-emerald-800", INACTIVE: "bg-slate-200 text-slate-700",
};
export const STATUS_HEX: Record<string, string> = {
  PENDING: "#f59e0b", ASSIGNED: "#0ea5e9", ACCEPTED: "#6366f1", PICKED_UP: "#8b5cf6", IN_TRANSIT: "#3b82f6",
  DELIVERED: "#10b981", CANCELLED: "#94a3b8", FAILED: "#f43f5e",
};

export function Badge({ v }: { v: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${COLORS[v] || "bg-slate-100"}`}>{v.replace("_", " ")}</span>;
}

// ---------- toast ----------
const ToastCtx = createContext<(msg: string, kind?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const push = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2">
        {items.map((i) => (
          <div key={i.id} className={`rounded-lg px-4 py-3 text-sm text-white shadow-lg ${i.kind === "ok" ? "bg-emerald-600" : "bg-rose-600"}`}>{i.msg}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- modal & confirm ----------
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" onClick={onClose}>
      <div className={`card mt-10 w-full ${wide ? "max-w-2xl" : "max-w-md"} p-5`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function Confirm({ title, text, onYes, onNo, danger = true }: { title: string; text: string; onYes: () => void; onNo: () => void; danger?: boolean }) {
  return (
    <Modal title={title} onClose={onNo}>
      <p className="mb-5 text-sm text-slate-600">{text}</p>
      <div className="flex justify-end gap-2">
        <button className="btn-ghost" onClick={onNo}>Cancel</button>
        <button className={danger ? "btn-danger" : "btn-primary"} onClick={onYes}>Confirm</button>
      </div>
    </Modal>
  );
}

// ---------- states ----------
export const Skeleton = ({ h = "h-24" }: { h?: string }) => <div className={`animate-pulse rounded-xl bg-slate-200 ${h}`} />;
export const ErrorBox = ({ msg, retry }: { msg: string; retry?: () => void }) => (
  <div className="card border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
    {msg} {retry && <button className="ml-2 underline" onClick={retry}>Retry</button>}
  </div>
);
export const Empty = ({ text }: { text: string }) => <div className="py-10 text-center text-sm text-slate-400">{text}</div>;

export function StatCard({ label, value, tone = "text-slate-900" }: { label: string; value: number | string; tone?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${tone}`}>{value}</div>
    </div>
  );
}

// ---------- table (server-side sort + pagination) ----------
export type Col<T> = { key: string; label: string; sortable?: boolean; render?: (r: T) => React.ReactNode };
export function DataTable<T extends { id: number }>({ cols, rows, loading, total, page, pageSize, onPage, sort, onSort, onRow, emptyText = "No records found" }: {
  cols: Col<T>[]; rows: T[]; loading?: boolean; total?: number; page?: number; pageSize?: number; onPage?: (p: number) => void;
  sort?: string; onSort?: (s: string) => void; onRow?: (r: T) => void; emptyText?: string;
}) {
  const pages = total && pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              {cols.map((c) => (
                <th key={c.key} className="whitespace-nowrap px-4 py-3 font-semibold">
                  {c.sortable && onSort ? (
                    <button className="inline-flex items-center gap-1 hover:text-slate-800" onClick={() => onSort(sort === c.key ? "-" + c.key : c.key)}>
                      {c.label} <ArrowUpDown size={12} className={sort?.replace("-", "") === c.key ? "text-indigo-600" : ""} />
                    </button>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && Array.from({ length: 5 }).map((_, i) => (
              <tr key={i}><td colSpan={cols.length} className="px-4 py-3"><div className="h-4 animate-pulse rounded bg-slate-100" /></td></tr>
            ))}
            {!loading && rows.map((r) => (
              <tr key={r.id} className={onRow ? "cursor-pointer hover:bg-slate-50" : ""} onClick={() => onRow?.(r)}>
                {cols.map((c) => <td key={c.key} className="whitespace-nowrap px-4 py-3">{c.render ? c.render(r) : String((r as any)[c.key] ?? "—")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && rows.length === 0 && <Empty text={emptyText} />}
      {onPage && total !== undefined && (
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
          <span>{total} records</span>
          <div className="flex items-center gap-2">
            <button className="btn-ghost !px-2 !py-1" disabled={(page || 1) <= 1} onClick={() => onPage((page || 1) - 1)}><ChevronLeft size={14} /></button>
            <span>Page {page} / {pages}</span>
            <button className="btn-ghost !px-2 !py-1" disabled={(page || 1) >= pages} onClick={() => onPage((page || 1) + 1)}><ChevronRight size={14} /></button>
          </div>
        </div>
      )}
    </div>
  );
}

export const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><label className="label">{label}</label>{children}</div>
);
