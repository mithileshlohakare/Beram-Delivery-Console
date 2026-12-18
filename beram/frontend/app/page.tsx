"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { auth } from "@/lib/api";

export default function Home() {
  const r = useRouter();
  useEffect(() => { const u = auth.user(); r.replace(!u ? "/login" : u.role === "ADMIN" ? "/admin/dashboard" : "/rider/dashboard"); }, [r]);
  return null;
}
