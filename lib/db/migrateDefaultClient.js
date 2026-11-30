// One-time, idempotent migration to multi-client.
//
// Before multi-client, the dashboard served exactly one company, whose
// BambooHR credentials lived in BAMBOOHR_SUBDOMAIN / BAMBOOHR_API_KEY and
// whose data had no clientId. This creates that company as the first client
// (slug "default", credentials copied from the env vars and stored
// encrypted) and stamps every existing document with its id. Safe to call
// repeatedly: it does nothing once the default client is marked migrated,
// and the backfill only touches documents that have no clientId yet.
import { getClientsCollection, getRawCollection } from "@/lib/db/collections";
import { encryptSecret } from "@/lib/crypto";

const CLIENT_SCOPED = [
  "revenue_snapshots",
  "tips",
  "bonuses",
  "state_burden_rates",
  "property_states",
  "report_subscriptions",
  "payroll_approvals",
  "users",
];

export async function ensureDefaultClientMigrated() {
  const clients = await getClientsCollection();
  let def = await clients.findOne({ slug: "default" });

  if (!def) {
    // Nothing to migrate if this deployment never had single-client creds.
    const subdomain = process.env.BAMBOOHR_SUBDOMAIN;
    const apiKey = process.env.BAMBOOHR_API_KEY;
    const hasLegacyCreds = !!(subdomain && apiKey);
    // Only auto-create when there are no clients at all (a fresh multi-client
    // deployment with no legacy data shouldn't get a phantom "default").
    if ((await clients.countDocuments({}, { limit: 1 })) > 0) return null;
    if (!hasLegacyCreds) return null;

    const doc = {
      name: process.env.DEFAULT_CLIENT_NAME || "Default Client",
      slug: "default",
      active: true,
      bamboo: { subdomain: subdomain.trim().toLowerCase(), apiKeyEnc: encryptSecret(apiKey.trim()) },
      createdAt: new Date(),
      createdBy: "migration",
      migrationDone: false,
    };
    try {
      await clients.insertOne(doc);
    } catch {
      // another request created it first — fine
    }
    def = await clients.findOne({ slug: "default" });
  }

  if (!def) return null;
  if (def.migrationDone) return String(def._id);

  const clientId = String(def._id);
  for (const name of CLIENT_SCOPED) {
    const col = await getRawCollection(name);
    await col.updateMany({ clientId: { $exists: false } }, { $set: { clientId } });
  }
  await clients.updateOne({ _id: def._id }, { $set: { migrationDone: true, migratedAt: new Date() } });
  return clientId;
}
