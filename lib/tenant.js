// Per-request "which client am I serving" context.
//
// One deployment serves many clients. Everything that touches client data
// (BambooHR credentials, MongoDB collections, the in-memory cache) reads the
// current client id from here instead of taking it as an argument, so a
// route can't accidentally forget to scope a query: with no client set,
// those helpers throw rather than fall back to "all clients".
//
// Server-only (uses node:async_hooks). Never import from client components
// or from middleware.js (Edge runtime).
import { AsyncLocalStorage } from "node:async_hooks";

const storage = new AsyncLocalStorage();

export class TenantError extends Error {
  constructor(message = "No client is selected for this request.") {
    super(message);
    this.name = "TenantError";
  }
}

/** Runs `fn` with `clientId` as the current client for everything it awaits. */
export function runWithClient(clientId, fn) {
  if (!clientId) throw new TenantError();
  return storage.run({ clientId: String(clientId) }, fn);
}

/** Current client id; throws if called outside runWithClient/withClient. */
export function currentClientId() {
  const store = storage.getStore();
  if (!store?.clientId) throw new TenantError();
  return store.clientId;
}

/** Current client id or null (used by the cache, which must never throw). */
export function tryClientId() {
  return storage.getStore()?.clientId ?? null;
}
