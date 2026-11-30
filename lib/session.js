import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySession, OWNER_ROLE } from "@/lib/auth";
import { runWithClient } from "@/lib/tenant";
import { getClientById } from "@/lib/db/clients";

/** Returns the current session, or null if not logged in. */
export async function getSession() {
  const cookieStore = await cookies();
  return verifySession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
}

/**
 * Returns the session if it's logged in and has one of `allowedRoles`,
 * otherwise returns a ready-to-return NextResponse error — callers should
 * check `if (result instanceof NextResponse) return result;`.
 */
export async function requireRole(allowedRoles) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  if (!allowedRoles.includes(session.role)) {
    return NextResponse.json(
      { error: `Requires one of: ${allowedRoles.join(", ")}.` },
      { status: 403 }
    );
  }
  return session;
}

/**
 * Resolves the property a request is actually allowed to see, given the
 * session. If the session has no property restriction (property is
 * null/unset — Admins, Payroll Managers without a restriction, or legacy
 * env-based accounts), the requested property passes through unchanged.
 * If the session IS restricted to one property, that property is returned
 * regardless of what was requested — a restricted user asking for a
 * different property (whether through the UI or by calling the API
 * directly) silently gets their own property's data instead, not an
 * error and not someone else's data. This is the actual security
 * boundary; the frontend's locked dropdown is just a convenience on top
 * of this, not a substitute for it.
 */
export function resolveAllowedProperty(session, requestedProperty) {
  if (session?.property) return session.property;
  return requestedProperty;
}

/**
 * Wraps an API route handler so it runs inside its caller's client
 * context. Everything the handler touches that is client-scoped — the
 * BambooHR credentials, MongoDB collections from lib/db/collections.js and
 * the response cache — then resolves to THIS session's client.
 *
 * Fails closed: no session → 401; a platform Owner (no client) → 403; a
 * session without a client, or whose client was deactivated or deleted →
 * 401/403. The client id always comes from the signed session cookie,
 * never from the request, so it can't be chosen by the caller.
 *
 *   export const GET = withClient(async (request) => { ... });
 */
export function withClient(handler) {
  return async function wrapped(request, context) {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
    }
    if (session.role === OWNER_ROLE) {
      return NextResponse.json({ error: "Owner accounts manage clients; they don't have a client's data to view." }, { status: 403 });
    }
    if (!session.clientId) {
      return NextResponse.json({ error: "Your session is out of date. Please sign in again." }, { status: 401 });
    }

    let client;
    try {
      client = await getClientById(session.clientId);
    } catch (err) {
      return NextResponse.json({ error: `Database error: ${err.message}` }, { status: 500 });
    }
    if (!client || !client.active) {
      return NextResponse.json({ error: "This client account is inactive. Contact your account manager." }, { status: 403 });
    }

    return runWithClient(session.clientId, () => handler(request, context));
  };
}

/** For Owner-only routes (client management): returns the session or an error response. */
export async function requireOwner() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  if (session.role !== OWNER_ROLE) return NextResponse.json({ error: "Owner access only." }, { status: 403 });
  return session;
}
