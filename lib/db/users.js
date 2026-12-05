import { getUsersCollection } from "@/lib/db/collections";
import { getConfiguredUsers, hashPassword, ROLES } from "@/lib/auth";
import { ensureDefaultClientMigrated } from "@/lib/db/migrateDefaultClient";
import { getClientById } from "@/lib/db/clients";

/**
 * One-time migration: if the `users` collection is empty but USERS_JSON
 * (or the legacy ADMIN_PASSWORD fallback) has accounts configured, import
 * them into the database with properly hashed passwords. Safe to call on
 * every login attempt — it's a no-op once the collection has any users.
 */
export async function ensureUsersImported() {
  const collection = await getUsersCollection();
  const existing = await collection.countDocuments({}, { limit: 1 });
  if (existing > 0) return;

  const legacyUsers = getConfiguredUsers();
  if (legacyUsers.length === 0) return;

  // Imported accounts belong to the default client (the company that used
  // this dashboard before it became multi-client).
  const defaultClientId = await ensureDefaultClientMigrated();
  if (!defaultClientId) return;

  const docs = await Promise.all(
    legacyUsers.map(async (u) => ({
      username: u.username,
      passwordHash: await hashPassword(u.password),
      name: u.name,
      role: u.role,
      clientId: defaultClientId,
      property: null, // migrated USERS_JSON accounts keep full (unrestricted) access
      active: true,
      createdAt: new Date(),
      createdBy: null, // null marks accounts imported from USERS_JSON, not created via the UI
    }))
  );

  // Insert one at a time so a duplicate username (if this races with
  // another request) fails only that document, not the whole import.
  for (const doc of docs) {
    await collection.updateOne({ username: doc.username }, { $setOnInsert: doc }, { upsert: true });
  }
}

export async function findDbUser(username, password) {
  const { verifyPassword } = await import("@/lib/auth");
  const collection = await getUsersCollection();
  const user = await collection.findOne({ username, active: true });
  if (!user) return null;
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;
  // A user must belong to an existing, active client to sign in.
  if (!user.clientId) return null;
  const client = await getClientById(user.clientId);
  if (!client || !client.active) return null;
  return { ...user, clientName: client.name };
}

export async function listUsers(clientId) {
  if (!clientId) throw new Error("clientId is required to list users.");
  const collection = await getUsersCollection();
  return collection.find({ clientId: String(clientId) }).sort({ createdAt: 1 }).toArray();
}

export async function countActiveAdmins(clientId, excludeId = null) {
  if (!clientId) throw new Error("clientId is required.");
  const collection = await getUsersCollection();
  const query = { role: "Admin", active: true, clientId: String(clientId) };
  if (excludeId) query._id = { $ne: excludeId };
  return collection.countDocuments(query);
}

/**
 * Self-service: a user updates their own display name (not username,
 * password, role, or property — those stay Admin-only via the Team
 * Access routes). Returns the new name on success.
 */
export async function updateOwnName(username, newName) {
  const trimmed = String(newName || "").trim();
  if (trimmed.length < 1) throw new Error("Name can't be empty.");
  if (trimmed.length > 100) throw new Error("Name is too long.");

  const collection = await getUsersCollection();
  const result = await collection.updateOne({ username }, { $set: { name: trimmed } });
  if (result.matchedCount === 0) throw new Error("User not found — this account may only exist via the legacy USERS_JSON config, not the database yet.");
  return trimmed;
}

/**
 * Normalises a restriction (array or single string) into the stored
 * fields. `properties` holds the full list; `property` keeps the first
 * location as a fail-safe for any code that still reads one value (it can
 * only ever be narrower, never wider, than the list).
 */
export function normalizeProperties(input) {
  const arr = Array.isArray(input) ? input : input ? [input] : [];
  return [...new Set(arr.map((p) => String(p).trim()).filter((p) => p && p !== "All Locations"))];
}
export function propertyFields(input) {
  const list = normalizeProperties(input);
  return { properties: list, property: list[0] || null };
}

export async function createUser({ username, password, name, role, property, properties, createdBy, clientId }) {
  if (!clientId) throw new Error("clientId is required to create a user.");
  if (!ROLES.includes(role)) throw new Error(`Invalid role. Must be one of: ${ROLES.join(", ")}`);
  if (!username || username.length < 3) throw new Error("Username must be at least 3 characters.");
  if (!password || password.length < 8) throw new Error("Password must be at least 8 characters.");

  const collection = await getUsersCollection();
  const existing = await collection.findOne({ username });
  if (existing) throw new Error("That username is already taken.");

  const doc = {
    username,
    passwordHash: await hashPassword(password),
    name: name || username,
    clientId: String(clientId),
    role,
    // null/"" = full access to every property; a specific value restricts
    // the account to only that one — enforced server-side (see
    // lib/session.js resolveAllowedProperty), not just hidden in the UI.
    ...propertyFields(properties ?? property),
    active: true,
    createdAt: new Date(),
    createdBy,
  };
  const result = await collection.insertOne(doc);
  return { ...doc, _id: result.insertedId, passwordHash: undefined };
}
