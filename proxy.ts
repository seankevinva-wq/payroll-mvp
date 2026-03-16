/**
 * proxy.ts — runs in the Edge Runtime (no Node.js APIs allowed).
 * Uses fetch + manual JWT decode instead of @supabase/supabase-js.
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // Skip auth enforcement if Supabase isn't configured
  if (!supabaseUrl || !serviceRoleKey) return NextResponse.next();

  const path = request.nextUrl.pathname;
  const projectRef = supabaseUrl.replace("https://", "").split(".")[0];
  const accessToken = extractAccessToken(request.cookies, projectRef);

  // Unauthenticated → login
  if (!accessToken && (path.startsWith("/worker") || path.startsWith("/admin"))) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Already logged in → skip login page
  if (accessToken && path === "/login") {
    return NextResponse.redirect(new URL("/worker", request.url));
  }

  // Admin route → verify HR or supervisor role via Supabase REST API
  if (accessToken && path.startsWith("/admin")) {
    const payload = decodeJwtPayload(accessToken);
    if (!payload?.sub) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    // Check token expiry
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    // Fetch employee role from Supabase REST API (Edge-compatible)
    const userRole = await fetchUserRole(supabaseUrl, serviceRoleKey, payload.sub);
    if (userRole !== "hr" && userRole !== "supervisor") {
      return NextResponse.redirect(new URL("/worker", request.url));
    }
  }

  return NextResponse.next();
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Extracts the Supabase access token from request cookies.
 * Handles all known @supabase/ssr cookie formats:
 *   - base64-{base64url(JSON)}  ← @supabase/ssr v0.5+ default
 *   - JSON string               ← older @supabase/ssr
 *   - URL-encoded               ← legacy supabase-js v1
 */
function extractAccessToken(
  cookies: NextRequest["cookies"],
  projectRef: string
): string | null {
  const candidates = [
    `sb-${projectRef}-auth-token`,
    `sb-${projectRef}-auth-token.0`,
  ];

  for (const name of candidates) {
    const raw = cookies.get(name)?.value;
    if (!raw) continue;

    // base64- prefix format: base64-{base64url encoded JSON}
    if (raw.startsWith("base64-")) {
      try {
        const b64 = raw.slice(7); // strip "base64-"
        const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
        const json = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
        const parsed = JSON.parse(json);
        if (parsed?.access_token) return parsed.access_token;
      } catch {}
      continue;
    }

    // Plain JSON format: {"access_token":"eyJ..."}
    try {
      const parsed = JSON.parse(decodeURIComponent(raw));
      if (parsed?.access_token) return parsed.access_token;
    } catch {}

    // URL-encoded format: access_token=eyJ...&refresh_token=...
    try {
      const params = new URLSearchParams(raw);
      const token = params.get("access_token");
      if (token) return token;
    } catch {}
  }

  return null;
}

interface JwtPayload {
  sub?: string;
  exp?: number;
  [key: string]: unknown;
}

/** Decode JWT payload without verification (token was issued by Supabase). */
function decodeJwtPayload(token: string): JwtPayload | null {
  try {
    const [, payloadB64] = token.split(".");
    const padded = payloadB64 + "=".repeat((4 - (payloadB64.length % 4)) % 4);
    const json = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Fetch the user's role from the employees table via Supabase REST API. */
async function fetchUserRole(
  supabaseUrl: string,
  serviceRoleKey: string,
  userId: string
): Promise<string | null> {
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/employees?id=eq.${userId}&select=user_role&limit=1`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows: { user_role: string }[] = await res.json();
    return rows[0]?.user_role ?? null;
  } catch {
    return null;
  }
}

export const config = {
  matcher: ["/worker", "/admin", "/login"],
};
