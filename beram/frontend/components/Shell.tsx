"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LayoutDashboard, Package, Bike, Store, BarChart3, Settings, History, LogOut, Menu, Truck } from "lucide-react";
import { auth, User } from "@/lib/api";
import { Skeleton } from "./ui";

const NAV = {
  ADMIN: [
    { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/admin/orders", label: "Orders", icon: Package },
    { href: "/admin/riders", label: "Riders", icon: Bike },
    { href: "/admin/stores", label: "Stores", icon: Store },
    { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
    { href: "/admin/settings", label: "Settings", icon: Settings },
  ],
  RIDER: [
    { href: "/rider/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/rider/orders", label: "My Orders", icon: Package },
    { href: "/rider/history", label: "History", icon: History },
  ],
};

export default function Shell({ role, children }: { role: "ADMIN" | "RIDER"; children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    const u = auth.user();
    if (!u || !auth.token()) return router.replace("/login");
    if (u.role !== role) return router.replace(u.role === "ADMIN" ? "/admin/dashboard" : "/rider/dashboard");
    setUser(u);
  }, [role, router]);

  if (!user) return <div className="p-8"><Skeleton h="h-40" /></div>;
  const logout = () => { auth.clear(); router.replace("/login"); };

  return (
    <div className="flex min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-40 w-60 border-r border-slate-200 bg-white p-4 transition-transform md:static md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="mb-6 flex items-center gap-2 px-2 text-lg font-bold text-indigo-700"><Truck size={22} /> BERAM Console</div>
        <nav className="space-y-1">
          {NAV[role].map(({ href, label, icon: I }) => (
            <Link key={href} href={href} onClick={() => setOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${path.startsWith(href) ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"}`}>
              <I size={18} /> {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
          <button className="md:hidden" onClick={() => setOpen(!open)}><Menu /></button>
          <div className="hidden text-sm text-slate-500 md:block">{role === "ADMIN" ? "Administrator" : "Rider"} portal</div>
          <div className="flex items-center gap-3 text-sm">
            <div className="text-right leading-tight"><div className="font-medium">{user.name}</div><div className="text-xs text-slate-500">{user.email}</div></div>
            <button className="btn-ghost" onClick={logout}><LogOut size={16} /> Logout</button>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
