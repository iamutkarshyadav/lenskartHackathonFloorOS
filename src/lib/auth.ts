import type { NextRequest } from "next/server";

export type UserRole = "ADMIN" | "SUPERVISOR" | "FLOOR_STAFF";

export interface DemoAccount {
  email: string;
  password: string;
  badgeId: string;
  role: UserRole;
  name: string;
  defaultRoute: string;
  permissionsSummary: string;
}

export interface SessionUser {
  email: string;
  badgeId: string;
  role: UserRole;
  name: string;
}

export const SESSION_COOKIE_NAME = "flooros_session";

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: "admin@lenskart.os",
    password: "ADMIN-01",
    badgeId: "ADMIN-01",
    role: "ADMIN",
    name: "Operations Admin",
    defaultRoute: "/supervisor/sop-builder",
    permissionsSummary: "FULL ACCESS: FLOOR HUD + CONTROL TOWER + SOP STUDIO",
  },
  {
    email: "sup@lenskart.os",
    password: "SUP-04",
    badgeId: "SUP-04",
    role: "SUPERVISOR",
    name: "Floor Supervisor",
    defaultRoute: "/supervisor",
    permissionsSummary: "CONTROL TOWER + FLOOR HUD + OVERRIDES & SIGN-OFFS",
  },
  {
    email: "tech@lenskart.os",
    password: "TECH-12",
    badgeId: "TECH-12",
    role: "FLOOR_STAFF",
    name: "Assembly Technician",
    defaultRoute: "/",
    permissionsSummary: "FLOOR HUD (/) + DEMO QR SHEET (/demo-qr) ONLY",
  },
];

export function findAccountByQuickRole(role: UserRole): DemoAccount | undefined {
  return DEMO_ACCOUNTS.find((a) => a.role === role);
}

export function findAccountByCredentials(
  email: string,
  password: string
): DemoAccount | undefined {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPass = password.trim();
  return DEMO_ACCOUNTS.find(
    (a) =>
      a.email.toLowerCase() === cleanEmail &&
      (a.password === cleanPass || a.badgeId === cleanPass.toUpperCase())
  );
}

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || "flooros-dev-hmac-secret-2026";
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded =
      input.replace(/-/g, "+").replace(/_/g, "/") +
      "===".slice((input.length + 3) % 4);
    const binary = atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function getHmacKey(): Promise<CryptoKey> {
  const secretBytes = new TextEncoder().encode(getSessionSecret());
  return crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function encodeSessionCookie(user: SessionUser): Promise<string> {
  const encoder = new TextEncoder();
  const payload = toBase64Url(encoder.encode(JSON.stringify(user)));
  const key = await getHmacKey();
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload)
  );
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function decodeSessionCookie(
  raw?: string
): Promise<SessionUser | null> {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  const [payload, sigB64] = parts;
  try {
    const sigBytes = fromBase64Url(sigB64);
    const payloadBytes = fromBase64Url(payload);
    if (!sigBytes || !payloadBytes) return null;

    const key = await getHmacKey();
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      new TextEncoder().encode(payload)
    );
    if (!valid) return null;

    const json = new TextDecoder().decode(payloadBytes);
    const parsed = JSON.parse(json) as Partial<SessionUser>;
    if (
      parsed &&
      parsed.email &&
      parsed.badgeId &&
      parsed.role &&
      parsed.name
    ) {
      return parsed as SessionUser;
    }
    return null;
  } catch {
    return null;
  }
}

export async function requireRole(
  req: NextRequest,
  allowedRoles?: UserRole[]
): Promise<
  { user: SessionUser; error?: undefined } | { user?: undefined; error: Response }
> {
  const raw = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = await decodeSessionCookie(raw);
  if (!user) {
    return {
      error: Response.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return {
      error: Response.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return { user };
}

export function getDefaultRouteForRole(role: UserRole): string {
  if (role === "ADMIN") return "/supervisor/sop-builder";
  if (role === "SUPERVISOR") return "/supervisor";
  return "/";
}
