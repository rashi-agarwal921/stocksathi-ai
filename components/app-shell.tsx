"use client";

import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Bot,
  LayoutDashboard,
  Package,
  Percent,
  Receipt,
  Settings,
  ShoppingCart,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { guestStore } from "@/lib/guest-store";

const nav = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/pos", label: "POS Billing", icon: ShoppingCart },
  { href: "/products", label: "Products", icon: Package },
  { href: "/inventory", label: "Inventory", icon: Warehouse },
  { href: "/offers", label: "Offers", icon: Percent },
  { href: "/sales", label: "Sales History", icon: Receipt },
  { href: "/assistant", label: "AI Assistant", icon: Bot },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isGuest, setIsGuest] = useState(() => (typeof window !== "undefined" ? guestStore.isGuest() : false));

  useEffect(() => {
    const active = guestStore.isGuest();
    const timer = setTimeout(() => {
      setIsGuest(active);
    }, 0);
    return () => clearTimeout(timer);
  }, [pathname]);

  function handleExitGuest() {
    guestStore.reset();
    guestStore.setGuestActive(false);
    setIsGuest(false);
    router.push("/login");
    router.refresh();
  }

  const isAuthPage = pathname === "/login" || pathname === "/signup";

  if (isAuthPage) {
    return (
      <div className="min-h-screen bg-[#f4f7f4] text-emerald-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
        <main className="w-full">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f7f4] text-emerald-950">
      {/* Persistent Guest Demo Banner */}
      {isGuest && (
        <div className="bg-amber-500 text-amber-950 px-4 py-2.5 text-xs sm:text-sm font-medium flex flex-wrap items-center justify-between shadow-sm sticky top-0 z-50 border-b border-amber-600">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-950" />
            <span>
              <strong>Guest Demo Mode:</strong> Changes are temporary in memory and will NOT be saved to any database. Data resets on refresh/exit.
            </span>
          </div>
          <div className="flex items-center gap-3 mt-1 sm:mt-0">
            <button
              type="button"
              onClick={handleExitGuest}
              className="bg-amber-900 text-amber-50 hover:bg-amber-950 px-2.5 py-1 rounded text-xs font-semibold transition"
            >
              Exit Guest Demo
            </button>
            <Link
              href="/login"
              onClick={handleExitGuest}
              className="underline text-amber-950 font-semibold text-xs hover:text-black"
            >
              Sign In to Save
            </Link>
          </div>
        </div>
      )}

      <div className="lg:hidden flex items-center justify-between border-b border-emerald-100 bg-[#10241c] px-4 py-3 text-white">
        <p className="font-semibold">StockSathi AI {isGuest && <span className="text-amber-300 text-xs ml-1">(Guest Demo)</span>}</p>
        <button type="button" onClick={() => setOpen((value) => !value)} className="rounded-md px-3 py-1 text-sm">
          Menu
        </button>
      </div>
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 w-64 border-r border-emerald-900/40 bg-[#10241c] p-4 text-emerald-50 transition lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          isGuest ? "top-10 lg:top-10" : "top-0",
        )}
      >
        <div className="mb-6 px-2">
          <p className="text-lg font-semibold tracking-tight">StockSathi AI</p>
          <p className="text-xs text-emerald-200/80">
            {isGuest ? "Guest Demo (Sample Data)" : "Grocery POS & inventory"}
          </p>
        </div>
        <nav className="space-y-1">
          {nav.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition",
                  active ? "bg-emerald-500/20 text-white" : "text-emerald-100/80 hover:bg-white/5",
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-8 border-t border-emerald-900/60 pt-4 px-2 text-xs text-emerald-300/80">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <span className={cn("h-2 w-2 rounded-full", isGuest ? "bg-amber-400" : "bg-emerald-400")} />
              {isGuest ? "Guest Session" : "Store Active"}
            </span>
            {isGuest ? (
              <button
                type="button"
                onClick={handleExitGuest}
                className="text-amber-200 hover:text-white underline cursor-pointer"
              >
                Exit Demo
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await fetch("/api/auth/session", { method: "POST" });
                  router.push("/login");
                  router.refresh();
                }}
                className="text-emerald-200 hover:text-white underline cursor-pointer"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      </aside>
      <main className="lg:pl-64">
        <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}
