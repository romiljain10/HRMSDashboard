import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySession, OWNER_ROLE } from "@/lib/auth";

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  // Always allow the login page itself, the auth API routes, and the cron
  // endpoint — Vercel's cron trigger has no login session, only the
  // Authorization: Bearer CRON_SECRET header, which the route checks
  // itself. Without this exemption, every scheduled run would silently
  // get redirected to /login before ever reaching that check.
  if (pathname.startsWith("/login") || pathname.startsWith("/api/auth") || pathname.startsWith("/api/cron")) {
    return NextResponse.next();
  }

  // If no signing secret is configured at all, sessions can't exist: fail
  // open with a warning rather than locking the operator out entirely —
  // but this must be set before sharing the URL with anyone else.
  if (!process.env.SESSION_SECRET && !process.env.ADMIN_PASSWORD) {
    return NextResponse.next();
  }

  const cookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySession(cookie);

  const isApi = pathname.startsWith("/api/");
  const isOwner = session?.role === OWNER_ROLE;
  // A signed-in user must be either the platform Owner or belong to a
  // client. Sessions issued before multi-client have no clientId and are
  // asked to sign in again (which also runs the data migration).
  const valid = !!session?.username && (isOwner || !!session?.clientId);

  if (!valid) {
    if (isApi) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Owners manage clients only; client users never see the owner area.
  const isOwnerArea = pathname.startsWith("/clients") || pathname.startsWith("/api/owner");
  if (isOwner && !isOwnerArea && !isApi) {
    return NextResponse.redirect(new URL("/clients", request.url));
  }
  if (!isOwner && isOwnerArea) {
    if (isApi) return NextResponse.json({ error: "Owner access only." }, { status: 403 });
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.svg$).*)"],
};
