import { getDb } from "@/lib/db/mongodb";
import { currentClientId } from "@/lib/tenant";

/**
 * MULTI-CLIENT: every collection below except `users` and `clients` is
 * client-scoped. Each document carries a `clientId` (string) and the
 * getters return a scoped wrapper that adds `clientId: <current client>`
 * to every filter, insert and pipeline — so no route can read or write
 * another client's data by forgetting a filter. The current client comes
 * from lib/tenant.js (set per request by withClient in lib/session.js).
 * `users` documents also carry clientId but are queried explicitly (login
 * has no client yet; the platform owner sees all). `clients` is global.
 *
 * Collection schemas (documented here since MongoDB itself enforces none
 * of this — every write path should conform to these shapes).
 *
 * revenue_snapshots — one document per upload, per property, per period.
 * History is preserved (never overwritten) so corrections are auditable;
 * "current" value for a period is whichever has the latest uploadedAt.
 *   {
 *     property: string,          // matches a BambooHR location name, for joins
 *     periodStart: "YYYY-MM-DD",
 *     periodEnd: "YYYY-MM-DD",
 *     occupancyPct: number,      // e.g. 0.7325 for 73.25%
 *     adr: number,
 *     revpar: number,
 *     roomRevenue: number,
 *     totalRevenue: number,
 *     bookedRooms: number,       // its own uploaded column, not derived
 *     uploadedBy: string,        // username
 *     uploadedAt: ISODate,
 *     sourceFileName: string,    // audit trail — original upload's filename
 *     notes: string | null,
 *   }
 *
 * tips (displayed as "Gratuity") — one document per employee per property
 * per week. employeeId is resolved by matching employeeName against the
 * live BambooHR directory for that property at entry time — null if no
 * confident match was found (flagged as a warning, not silently dropped).
 * total = amount × (1 + burdenPct/100), computed server-side.
 *   {
 *     property: string,
 *     employeeName: string,
 *     employeeId: string | null,
 *     amount: number,
 *     burdenPct: number,
 *     total: number,
 *     weekStart: "YYYY-MM-DD",
 *     weekEnd: "YYYY-MM-DD",
 *     enteredBy: string,
 *     enteredAt: ISODate,
 *     sourceFileName: string | null,
 *   }
 *
 * bonuses — same shape as tips, separate collection.
 *
 * report_subscriptions — scheduled report deliveries.
 *   {
 *     reportKey: string,         // matches lib/reports/catalog.js keys
 *     recipients: string[],      // email addresses
 *     frequency: "weekly" | "monthly",
 *     dayOfWeek: number | null,  // 0-6, for weekly
 *     dayOfMonth: number | null, // 1-31, for monthly
 *     format: "CSV" | "XLSX" | "PDF",
 *     active: boolean,
 *     createdBy: string,
 *     createdAt: ISODate,
 *     lastSentAt: ISODate | null,
 *   }
 *
 * payroll_approvals — our own internal approve/reject workflow, layered on
 * top of (never written back to) BambooHR's own read-only approval status.
 *   {
 *     employeeId: string,        // BambooHR employee id
 *     periodStart: "YYYY-MM-DD",
 *     periodEnd: "YYYY-MM-DD",
 *     status: "Approved" | "Rejected" | "Pending",
 *     actedBy: string,           // username
 *     actedAt: ISODate,
 *     note: string | null,
 *   }
 *
 * state_burden_rates — one document per US state with a configured
 * burden %. States with no document here fall back to the existing
 * department-group-based burdenRateFor() logic (see lib/payroll/config.js).
 *   {
 *     state: string,        // e.g. "Montana" — matches lib/payroll/usStates.js
 *     burdenPct: number,    // e.g. 27.5 for 27.5%
 *     updatedBy: string,
 *     updatedAt: ISODate,
 *   }
 *
 * property_states — which US state each property/location is in, so
 * state_burden_rates can be looked up per employee via their location.
 *   {
 *     property: string,     // matches a BambooHR location name exactly
 *     state: string,
 *     updatedBy: string,
 *     updatedAt: ISODate,
 *   }
 *
 * users — replaces the USERS_JSON env var once self-service management
 * ships. Passwords are hashed (never plain text, unlike the env-var days).
 *   {
 *     username: string,          // unique
 *     passwordHash: string,
 *     name: string,
 *     role: "Admin" | "Payroll Manager" | "Viewer",
 *     active: boolean,
 *     createdAt: ISODate,
 *     createdBy: string | null,  // null for accounts imported from USERS_JSON
 *   }
 */

// --- client scoping -------------------------------------------------------

function scopeFilter(filter) {
  // clientId goes last so a caller-supplied clientId can never override it.
  return { ...(filter || {}), clientId: currentClientId() };
}

/**
 * Wraps a raw collection so every operation is limited to the current
 * client. Only the methods this app uses are exposed — anything else
 * (bulkWrite, findOneAndUpdate, …) must be added here deliberately so it
 * gets scoped too.
 */
function scoped(raw) {
  return {
    find: (filter, options) => raw.find(scopeFilter(filter), options),
    findOne: (filter, options) => raw.findOne(scopeFilter(filter), options),
    countDocuments: (filter, options) => raw.countDocuments(scopeFilter(filter), options),
    distinct: (field, filter, options) => raw.distinct(field, scopeFilter(filter), options),
    aggregate: (pipeline = [], options) => raw.aggregate([{ $match: { clientId: currentClientId() } }, ...pipeline], options),
    insertOne: (doc, options) => raw.insertOne({ ...doc, clientId: currentClientId() }, options),
    insertMany: (docs, options) => raw.insertMany(docs.map((d) => ({ ...d, clientId: currentClientId() })), options),
    updateOne: (filter, update, options) => raw.updateOne(scopeFilter(filter), withClientOnSet(update), options),
    updateMany: (filter, update, options) => raw.updateMany(scopeFilter(filter), withClientOnSet(update), options),
    deleteOne: (filter, options) => raw.deleteOne(scopeFilter(filter), options),
    deleteMany: (filter, options) => raw.deleteMany(scopeFilter(filter), options),
  };
}

// If an update $sets fields, also pin clientId so a document can never be
// moved to another client by an update that spreads user-shaped data.
function withClientOnSet(update) {
  if (update && update.$set) return { ...update, $set: { ...update.$set, clientId: currentClientId() } };
  return update;
}

async function scopedCollection(name) {
  return scoped((await getDb()).collection(name));
}

/** Unscoped access — only for users, clients, migration and cron fan-out. */
export async function getRawCollection(name) {
  return (await getDb()).collection(name);
}

export async function getRevenueSnapshotsCollection() {
  return scopedCollection("revenue_snapshots");
}

export async function getTipsCollection() {
  return scopedCollection("tips");
}

export async function getBonusesCollection() {
  return scopedCollection("bonuses");
}

export async function getStateBurdenRatesCollection() {
  return scopedCollection("state_burden_rates");
}

export async function getPropertyStatesCollection() {
  return scopedCollection("property_states");
}

export async function getReportSubscriptionsCollection() {
  return scopedCollection("report_subscriptions");
}

export async function getPayrollApprovalsCollection() {
  return scopedCollection("payroll_approvals");
}

/** Users are global (login looks up by username) — filter by clientId explicitly. */
export async function getUsersCollection() {
  return (await getDb()).collection("users");
}

/** One document per client: name, encrypted BambooHR credentials, status. */
export async function getClientsCollection() {
  return (await getDb()).collection("clients");
}

/**
 * Creates all indexes this app relies on. Safe to call repeatedly —
 * createIndex is a no-op if the index already exists with the same spec.
 * Called from the health-check route and can be re-run any time.
 * Indexes that used to be unique per whole database (state, property) are
 * replaced by per-client ones.
 */
export async function ensureIndexes() {
  const db = await getDb();

  async function dropIfExists(collection, indexName) {
    try {
      await db.collection(collection).dropIndex(indexName);
    } catch {
      // index (or collection) doesn't exist yet — nothing to drop
    }
  }

  // Replace the old whole-database indexes with per-client equivalents.
  await dropIfExists("state_burden_rates", "unique_state");
  await dropIfExists("property_states", "unique_property");
  await dropIfExists("revenue_snapshots", "property_period_uploaded");
  await dropIfExists("tips", "property_employee_week");
  await dropIfExists("tips", "employee_week");
  await dropIfExists("bonuses", "property_employee_week");
  await dropIfExists("bonuses", "employee_week");
  await dropIfExists("report_subscriptions", "active_subscriptions");
  await dropIfExists("payroll_approvals", "employee_period");

  await db.collection("revenue_snapshots").createIndex(
    { clientId: 1, property: 1, periodStart: 1, uploadedAt: -1 },
    { name: "client_property_period_uploaded" }
  );

  for (const name of ["tips", "bonuses"]) {
    await db.collection(name).createIndex(
      { clientId: 1, property: 1, employeeName: 1, weekStart: 1 },
      { name: "client_property_employee_week" }
    );
    await db.collection(name).createIndex(
      { clientId: 1, employeeId: 1, weekStart: 1 },
      { name: "client_employee_week" }
    );
  }

  await db.collection("report_subscriptions").createIndex(
    { clientId: 1, active: 1 },
    { name: "client_active_subscriptions" }
  );

  await db.collection("payroll_approvals").createIndex(
    { clientId: 1, employeeId: 1, periodStart: 1 },
    { name: "client_employee_period" }
  );

  await db.collection("users").createIndex(
    { username: 1 },
    { name: "unique_username", unique: true }
  );
  await db.collection("users").createIndex({ clientId: 1 }, { name: "client_users" });

  await db.collection("state_burden_rates").createIndex(
    { clientId: 1, state: 1 },
    { name: "client_unique_state", unique: true }
  );
  await db.collection("property_states").createIndex(
    { clientId: 1, property: 1 },
    { name: "client_unique_property", unique: true }
  );

  await db.collection("clients").createIndex({ slug: 1 }, { name: "unique_client_slug", unique: true });

  return { ok: true };
}
