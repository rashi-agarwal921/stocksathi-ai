"use client";

import { cn } from "@/lib/utils";
import {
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
import { useState } from "react";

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
      <div className="lg:hidden flex items-center justify-between border-b border-emerald-100 bg-[#10241c] px-4 py-3 text-white">
        <p className="font-semibold">StockSathi AI</p>
        <button type="button" onClick={() => setOpen((value) => !value)} className="rounded-md px-3 py-1 text-sm">
          Menu
        </button>
      </div>
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 w-64 border-r border-emerald-900/40 bg-[#10241c] p-4 text-emerald-50 transition lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className="mb-6 px-2">
          <p className="text-lg font-semibold tracking-tight">StockSathi AI</p>
          <p className="text-xs text-emerald-200/80">Grocery POS & inventory</p>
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
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Store Active
            </span>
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
          </div>
        </div>
      </aside>
      <main className="lg:pl-64">
        <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}
