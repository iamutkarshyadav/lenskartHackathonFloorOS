import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, decodeSessionCookie } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const raw = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = await decodeSessionCookie(raw);
  if (!user) {
    return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  }
  return NextResponse.json({ user });
}
