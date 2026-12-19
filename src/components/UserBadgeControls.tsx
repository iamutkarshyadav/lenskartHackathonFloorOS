"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { SessionUser } from "@/lib/auth";

export function useCurrentUser(): SessionUser | null {
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: SessionUser } | null) => {
        if (active && data?.user) {
          setUser(data.user);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return user;
}

export function UserBadgeControls({ user }: { user: SessionUser | null }) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      {user && (
        <span className="px-2 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#00E676] tabular-nums">
          {user.badgeId}
        </span>
      )}
      <button
        type="button"
        disabled={loggingOut}
        onClick={handleLogout}
        title="Switch Role / Logout"
        className="flex items-center gap-1 px-2 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.12em] text-[#737373] hover:text-[#F5F5F5] hover:border-[#52525B] cursor-pointer"
      >
        <LogOut className="w-3 h-3" />
        <span className="hidden xl:inline">SWITCH ROLE</span>
      </button>
    </div>
  );
}
