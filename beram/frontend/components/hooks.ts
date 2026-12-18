"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

/** Fetch + optional polling (so simulation progress shows up live). */
export function useApi<T = any>(path: string | null, pollMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const first = useRef(true);
  const load = useCallback(async () => {
    if (!path) return;
    if (first.current) setLoading(true);
    try { setData(await api<T>(path)); setError(""); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); first.current = false; }
  }, [path]);
  useEffect(() => { first.current = true; load(); }, [load]);
  useEffect(() => { if (!pollMs) return; const t = setInterval(load, pollMs); return () => clearInterval(t); }, [load, pollMs]);
  return { data, error, loading, reload: load, setData };
}
