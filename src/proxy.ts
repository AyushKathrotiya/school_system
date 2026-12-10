import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic check only: send visitors without a session cookie to /login.
 * Real authorisation happens on the server (requireUser + Postgres RLS).
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has("pgv_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/teacher/:path*", "/parent/:path*", "/admin/:path*", "/change-password"],
};
