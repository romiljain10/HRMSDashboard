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
 * The locations a session may see: an array of property names, or null
 * when the user is unrestricted. Reads `properties` (a list) and falls
 * back to the legacy single `property` so older sessions and accounts
 * keep working.
 */
export function allowedProperties(session) {
  const list = Array.isArray(session?.properties) ? session.properties.filter(Boolean) : [];
  if (list.length) return list;
  if (session?.property) return [session.property];
  return null;
}

/** True when the session may see/enter data for this property. */
export function canAccessProperty(session, property) {
  const allowed = allowedProperties(session);
  return !allowed || allowed.includes(property);
}

/**
 * Resolves which properties a request may actually see. Returns null for
 * "no filter" (unrestricted user asking for All Locations), otherwise an
 * array of property names to filter by.
 *
 * - Unrestricted user: the requested property, or null for all.
 * - Restricted user: the requested property if it is one of theirs;
 *   otherwise ALL of their own locations (never someone else's data, and
 *   not an error). "All Locations" therefore means "all of mine".
 *
 * This is the real security boundary; the dropdown is only a convenience.
 */
export function resolveAllowedProperties(session, requestedProperty) {
  const allowed = allowedProperties(session);
  const wanted = requestedProperty && requestedProperty !== "All Locations" ? requestedProperty : null;
  if (!allowed) return wanted ? [wanted] : null;
  return wanted && allowed.includes(wanted) ? [wanted] : allowed;
}

/** Mongo condition for a property field, or undefined for no filter. */
export function propertyCondition(props) {
  return props ? { $in: props } : undefined;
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
