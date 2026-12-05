import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, findUser, signSession, getConfiguredUsers, OWNER_ROLE } from "@/lib/auth";
import { ensureUsersImported, findDbUser } from "@/lib/db/users";
import { ensureDefaultClientMigrated } from "@/lib/db/migrateDefaultClient";
import { getClientById } from "@/lib/db/clients";
import { safeEqual } from "@/lib/crypto";

function ownerLogin(username, password) {
  const ownerUser = process.env.OWNER_USERNAME;
  const ownerPass = process.env.OWNER_PASSWORD;
  if (!ownerUser || !ownerPass) return null;
  // Evaluate both comparisons so timing doesn't reveal which one failed.
  const userOk = safeEqual(username, ownerUser);
  const passOk = safeEqual(password, ownerPass);
  if (userOk && passOk) {
    return { username: ownerUser, name: process.env.OWNER_NAME || "Platform Owner", role: OWNER_ROLE, property: null, clientId: null, clientName: null };
  }
  return null;
}

export async function POST(request) {
  const { username, password } = await request.json().catch(() => ({}));

  if (!username || !password) {
    return NextResponse.json({ error: "Username and password are required." }, { status: 400 });
  }

  let user = ownerLogin(username, password);

  // Database-backed accounts are the primary path for client users.
  // Falls back to the legacy env-based check if MongoDB isn't reachable, so
  // a database hiccup never locks everyone out.
  if (!user) {
    try {
      // First sign-in after the multi-client upgrade: turn the existing
      // single-company data into the first client (no-op afterwards).
      await ensureDefaultClientMigrated();
      await ensureUsersImported();
      const dbUser = await findDbUser(username, password);
      if (dbUser) {
        user = {
          username: dbUser.username,
          name: dbUser.name,
          role: dbUser.role,
          property: dbUser.property || null,
          properties: Array.isArray(dbUser.properties) && dbUser.properties.length ? dbUser.properties : (dbUser.property ? [dbUser.property] : null),
          clientId: String(dbUser.clientId),
          clientName: dbUser.clientName,
        };
      }
    } catch {
      // Fall through to the legacy check below.
    }
  }

  if (!user) {
    // Legacy env accounts (USERS_JSON / ADMIN_PASSWORD) predate clients. They
    // are accepted only if a default client exists to attach them to.
    if (getConfiguredUsers().length > 0) {
      const legacyUser = findUser(username, password);
      if (legacyUser) {
        try {
          const defaultClientId = await ensureDefaultClientMigrated();
          const client = defaultClientId ? await getClientById(defaultClientId) : null;
          if (client?.active) {
            user = { username: legacyUser.username, name: legacyUser.name, role: legacyUser.role, property: null, clientId: defaultClientId, clientName: client.name };
          }
        } catch {
          // no database — can't resolve a client, so no access
        }
      }
    } else if (!process.env.OWNER_USERNAME) {
      return NextResponse.json(
        { error: "No users are configured on the server (set OWNER_USERNAME/OWNER_PASSWORD, or USERS_JSON/ADMIN_PASSWORD)." },
        { status: 500 }
      );
    }
  }

  if (!user) {
    return NextResponse.json({ error: "Incorrect username or password." }, { status: 401 });
  }

  const sessionValue = await signSession(user);
  if (!sessionValue) {
    return NextResponse.json({ error: "SESSION_SECRET is not configured on the server." }, { status: 500 });
  }
  const res = NextResponse.json({ ok: true, user });
  res.cookies.set(SESSION_COOKIE_NAME, sessionValue, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });
  return res;
}
