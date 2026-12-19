import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  decodeSessionCookie,
} from "@/lib/auth";

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const rawCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = await decodeSessionCookie(rawCookie);

  if (!user) {
    const loginUrl = new URL("/login", req.url);
    return NextResponse.redirect(loginUrl);
  }

  if (user.role === "FLOOR_STAFF") {
    if (pathname.startsWith("/supervisor")) {
      return NextResponse.redirect(new URL("/", req.url));
    }
  } else if (user.role === "SUPERVISOR") {
    if (pathname.startsWith("/supervisor/sop-builder")) {
      return NextResponse.redirect(new URL("/supervisor", req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/demo-qr", "/supervisor/:path*"],
};
