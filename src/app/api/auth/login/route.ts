import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  UserRole,
  encodeSessionCookie,
  findAccountByCredentials,
  findAccountByQuickRole,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      quickRole?: UserRole;
    };

    const account = body.quickRole
      ? findAccountByQuickRole(body.quickRole)
      : body.email && body.password
      ? findAccountByCredentials(body.email, body.password)
      : undefined;

    if (!account) {
      return NextResponse.json(
        { error: "Invalid email or badge/password" },
        { status: 401 }
      );
    }

    const user = {
      email: account.email,
      badgeId: account.badgeId,
      role: account.role,
      name: account.name,
    };

    const res = NextResponse.json({
      user,
      redirectTo: account.defaultRoute,
    });

    res.cookies.set(SESSION_COOKIE_NAME, await encodeSessionCookie(user), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch {
    return NextResponse.json({ error: "Login failed" }, { status: 400 });
  }
}
