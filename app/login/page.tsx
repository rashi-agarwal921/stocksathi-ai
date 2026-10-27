"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { guestStore } from "@/lib/guest-store";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showResend, setShowResend] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [showGuestModal, setShowGuestModal] = useState(false);

  function handleEnterGuest() {
    guestStore.init();
    guestStore.setGuestActive(true);
    setShowGuestModal(false);
    router.push("/");
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResendMessage(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requiresEmailConfirmation || data.code === "EMAIL_NOT_CONFIRMED") {
          setShowResend(true);
        }
        throw new Error(data.error || "Login failed");
      }
      router.push("/");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unexpected error during login");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendEmail() {
    if (!email) return;
    setResending(true);
    setResendMessage(null);
    try {
      const res = await fetch("/api/auth/resend-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to resend confirmation email");
      }
      setResendMessage(data.message || "Confirmation email sent! Please check your inbox and spam folder.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to resend email");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-emerald-900/10 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-emerald-950">Welcome to StockSathi</h1>
          <p className="mt-1 text-sm text-emerald-800/70">
            Sign in to access your store inventory, billing, and analytics.
          </p>
        </div>

        {resendMessage && (
          <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 border border-emerald-200">
            {resendMessage}
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700 border border-red-200">
            <p>{error}</p>
            {showResend && (
              <button
                type="button"
                onClick={handleResendEmail}
                disabled={resending}
                className="mt-2.5 inline-block text-xs font-semibold text-emerald-800 underline hover:text-emerald-950 disabled:opacity-50"
              >
                {resending ? "Sending confirmation email..." : "Resend confirmation email to " + (email || "my email")}
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-emerald-900/80 mb-1">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@store.com"
              className="w-full rounded-xl border border-emerald-900/20 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-emerald-900/80 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-emerald-900/20 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-emerald-700 disabled:opacity-50 transition"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-emerald-900/10">
          <button
            type="button"
            onClick={() => setShowGuestModal(true)}
            className="w-full rounded-xl border border-amber-600/30 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 transition flex items-center justify-center gap-2"
          >
            <span>Continue as Guest</span>
            <span className="text-xs bg-amber-200 text-amber-950 px-1.5 py-0.5 rounded font-normal">Demo Mode</span>
          </button>
        </div>

        {showGuestModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-emerald-900/10 animate-in fade-in zoom-in-95 duration-150">
              <h2 className="text-lg font-bold text-emerald-950 mb-2">Guest Demo Mode</h2>
              <p className="text-sm text-emerald-900/80 leading-relaxed mb-6">
                You&apos;re entering Guest Demo Mode. Any changes you make, including products, stock, offers and bills, are temporary and will not be saved to your account or database. Your data will reset when you leave or refresh the demo. Log in or create an account to save your data.
              </p>
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowGuestModal(false)}
                  className="rounded-xl border border-emerald-900/20 px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleEnterGuest}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-emerald-700 transition"
                >
                  Continue as Guest
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 border-t border-emerald-900/10 pt-4 text-center text-xs text-emerald-800/80">
          Need a new store account?{" "}
          <Link href="/signup" className="font-semibold text-emerald-700 hover:underline">
            Register here
          </Link>
        </div>
      </div>
    </div>
  );
}
