// Client (tenant) records. One document per client:
//   { name, slug, active, bamboo: { subdomain, apiKeyEnc }, createdAt, createdBy,
//     migrationDone? }
// The BambooHR API key is stored encrypted (lib/crypto.js) and is only ever
// decrypted server-side, inside getBambooCredentials — it is never returned
// by any API route.
import { ObjectId } from "mongodb";
import { getClientsCollection, getRawCollection } from "@/lib/db/collections";
import { encryptSecret, decryptSecret } from "@/lib/crypto";

const CACHE_MS = 30_000;
const cache = new Map(); // clientId -> { value, expiresAt }

function toObjectId(id) {
  try {
    return new ObjectId(String(id));
  } catch {
    return null;
  }
}

export function invalidateClientCache(clientId) {
  if (clientId) cache.delete(String(clientId));
  else cache.clear();
}

export function slugify(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Client document (without secrets) by id, cached briefly. Null if missing. */
export async function getClientById(clientId) {
  const key = String(clientId);
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;

  const oid = toObjectId(key);
  if (!oid) return null;
  const col = await getClientsCollection();
  const doc = await col.findOne({ _id: oid });
  const value = doc || null;
  cache.set(key, { value, expiresAt: Date.now() + CACHE_MS });
  return value;
}

/** Decrypted BambooHR credentials for a client: { subdomain, apiKey }. */
export async function getBambooCredentials(clientId) {
  const client = await getClientById(clientId);
  if (!client) throw new Error("This client no longer exists.");
  if (!client.active) throw new Error("This client account is inactive.");
  if (!client.bamboo?.subdomain || !client.bamboo?.apiKeyEnc) return null;
  return { subdomain: client.bamboo.subdomain, apiKey: decryptSecret(client.bamboo.apiKeyEnc) };
}

/** Safe-to-return summary of a client document (no key material). */
export function publicClient(doc, extra = {}) {
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    active: !!doc.active,
    bambooSubdomain: doc.bamboo?.subdomain || null,
    bambooConnected: !!(doc.bamboo?.subdomain && doc.bamboo?.apiKeyEnc),
    createdAt: doc.createdAt,
    createdBy: doc.createdBy,
    ...extra,
  };
}

export async function listClients() {
  const col = await getClientsCollection();
  const clients = await col.find({}).sort({ createdAt: 1 }).toArray();
  const users = await getRawCollection("users");
  const counts = await users.aggregate([{ $match: { clientId: { $in: clients.map((c) => String(c._id)) } } }, { $group: { _id: "$clientId", n: { $sum: 1 } } }]).toArray();
  const byClient = new Map(counts.map((c) => [c._id, c.n]));
  return clients.map((c) => publicClient(c, { userCount: byClient.get(String(c._id)) || 0 }));
}

function normalizeSubdomain(input) {
  // Accept "acme", "acme.bamboohr.com" or a full URL; keep only the subdomain.
  let s = String(input || "").trim().toLowerCase();
  s = s.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.bamboohr\.com$/, "");
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(s)) throw new Error("BambooHR subdomain looks invalid (letters, numbers and hyphens only).");
  return s;
}

export async function createClient({ name, subdomain, apiKey, createdBy }) {
  const cleanName = String(name || "").trim();
  if (cleanName.length < 2) throw new Error("Client name must be at least 2 characters.");
  const slug = slugify(cleanName);
  if (!slug) throw new Error("Client name must contain letters or numbers.");
  const col = await getClientsCollection();
  if (await col.findOne({ slug })) throw new Error("A client with that name already exists.");

  const doc = {
    name: cleanName,
    slug,
    active: true,
    bamboo: {},
    createdAt: new Date(),
    createdBy,
    migrationDone: true,
  };
  if (subdomain || apiKey) {
    if (!subdomain || !apiKey) throw new Error("Enter both the BambooHR subdomain and API key.");
    doc.bamboo = { subdomain: normalizeSubdomain(subdomain), apiKeyEnc: encryptSecret(String(apiKey).trim()) };
  }
  const result = await col.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function updateClient(id, { name, active, subdomain, apiKey }) {
  const oid = toObjectId(id);
  if (!oid) throw new Error("Invalid client id.");
  const col = await getClientsCollection();
  const existing = await col.findOne({ _id: oid });
  if (!existing) throw new Error("Client not found.");

  const set = {};
  if (name !== undefined) {
    const n = String(name).trim();
    if (n.length < 2) throw new Error("Client name must be at least 2 characters.");
    set.name = n;
  }
  if (active !== undefined) set.active = !!active;
  if (subdomain !== undefined || apiKey !== undefined) {
    const newSub = subdomain !== undefined ? normalizeSubdomain(subdomain) : existing.bamboo?.subdomain;
    if (!newSub) throw new Error("Enter the BambooHR subdomain.");
    set["bamboo.subdomain"] = newSub;
    if (apiKey !== undefined && String(apiKey).trim() !== "") {
      set["bamboo.apiKeyEnc"] = encryptSecret(String(apiKey).trim());
    } else if (!existing.bamboo?.apiKeyEnc) {
      throw new Error("Enter the BambooHR API key.");
    }
  }
  if (Object.keys(set).length === 0) throw new Error("No changes provided.");
  await col.updateOne({ _id: oid }, { $set: set });
  invalidateClientCache(id);
  return col.findOne({ _id: oid });
}
