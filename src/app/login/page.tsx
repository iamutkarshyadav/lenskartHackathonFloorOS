"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Shield, UserCheck } from "lucide-react";
import { DEMO_ACCOUNTS, UserRole } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (payload: {
    email?: string;
    password?: string;
    quickRole?: UserRole;
  }) => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        redirectTo?: string;
        error?: string;
      };
      if (!res.ok || !data.redirectTo) {
        throw new Error(data.error || "Authentication failed");
      }
      router.push(data.redirectTo);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0A0A0A] text-[#F5F5F5]">
      {/* TOP BAR */}
      <header className="h-[48px] shrink-0 border-b border-[#262626] bg-[#111111] px-5 flex items-center justify-between">
        <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#F5F5F5]">
          LENSKART FLOOR-OS {"//"} OPERATOR AUTHENTICATION
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
          RBAC TERMINAL ACCESS
        </span>
      </header>

      {/* 2-COLUMN SPLIT */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0">
        {/* LEFT: Standard Monospace Email + Badge/Password Form */}
        <section className="border-r border-[#262626] bg-[#0A0A0A] p-8 lg:p-12 flex flex-col justify-center">
          <div className="w-full max-w-[420px] mx-auto space-y-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.15em] text-[#00E676]">
                <Lock className="w-3.5 h-3.5" />
                <span>OPERATOR SIGN-IN</span>
              </div>
              <h1 className="font-sans text-3xl font-bold tracking-[-0.02em] text-[#F5F5F5]">
                Workstation Terminal Login
              </h1>
              <p className="font-mono text-xs text-[#737373]">
                Enter assigned Lenskart FloorOS email and badge ID / password.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleLogin({ email, password });
              }}
              className="border border-[#262626] bg-[#111111] p-5 space-y-4"
            >
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1.5">
                  OPERATOR EMAIL
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tech@lenskart.os"
                  className="w-full bg-[#0A0A0A] border border-[#262626] px-3 py-2 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                />
              </div>

              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1.5">
                  BADGE ID / PASSWORD
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="TECH-12"
                  className="w-full bg-[#0A0A0A] border border-[#262626] px-3 py-2 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                />
              </div>

              {error && (
                <div className="border border-[#FF3B30] bg-[#0A0A0A] px-3 py-2 font-mono text-[11px] uppercase text-[#FF3B30]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-[#00E676] text-[#0A0A0A] hover:bg-[#00C864] disabled:opacity-50 font-mono text-xs font-bold uppercase tracking-[0.15em] cursor-pointer"
              >
                {loading ? "AUTHENTICATING..." : "SIGN IN TO TERMINAL"}
              </button>
            </form>
          </div>
        </section>

        {/* RIGHT: 1-CLICK DEMO ACCESS */}
        <section className="bg-[#0D0D0D] cad-dot-grid p-8 lg:p-12 flex flex-col justify-center overflow-y-auto">
          <div className="w-full max-w-[500px] mx-auto space-y-4">
            <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em]">
              <span className="flex items-center gap-2 text-[#F5F5F5] font-bold">
                <Shield className="w-3.5 h-3.5 text-[#00E676]" />
                1-CLICK DEMO ACCESS
              </span>
              <span className="text-[#737373]">STAGE INSTANT LOGIN</span>
            </div>

            <div className="space-y-3">
              {DEMO_ACCOUNTS.map((acc) => (
                <div
                  key={acc.role}
                  className="border border-[#262626] bg-[#111111] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <UserCheck className="w-4 h-4 text-[#00E676]" />
                      <span className="font-mono text-xs font-bold text-[#F5F5F5]">
                        {acc.role.replace("_", " ")}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 border border-[#262626] bg-[#0A0A0A] font-mono text-[10px] font-bold text-[#00E676] tabular-nums">
                      {acc.badgeId}
                    </span>
                  </div>

                  <div className="font-mono text-[11px] text-[#737373] space-y-0.5">
                    <div>
                      EMAIL: <span className="text-[#F5F5F5]">{acc.email}</span>{" "}
                      {"//"} PASS:{" "}
                      <span className="text-[#F5F5F5]">{acc.password}</span>
                    </div>
                    <div className="text-[10px] text-[#A1A1AA]">
                      {acc.permissionsSummary}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleLogin({ quickRole: acc.role })}
                    className="w-full py-2.5 border border-[#00E676] bg-[#0A0A0A] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] disabled:opacity-50 font-mono text-[11px] font-bold uppercase tracking-[0.15em] cursor-pointer transition-colors"
                  >
                    LOGIN AS {acc.role.replace("_", " ")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
