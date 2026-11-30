// Minimal in-memory cache for server-side BambooHR responses.
// Good enough for a single Node process; swap for Redis if you scale to
// multiple instances.

import { tryClientId } from "@/lib/tenant";

const store = new Map();

// Every key is prefixed with the current client id, so one client's cached
// BambooHR data can never be served to another (the cache is process-wide,
// shared by every request this instance handles).
function scopedKey(key) {
  return `${tryClientId() ?? "no-client"}|${key}`;
}

function ttlMs() {
  const seconds = Number(process.env.BAMBOOHR_CACHE_TTL) || 60;
  return seconds * 1000;
}

export async function cached(rawKey, fn) {
  const key = scopedKey(rawKey);
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value;
  }

  const value = await fn();
  store.set(key, { value, expiresAt: now + ttlMs() });
  return value;
}

export function invalidate(key) {
  store.delete(scopedKey(key));
}

export function invalidatePrefix(prefix) {
  const scoped = scopedKey(prefix);
  for (const key of store.keys()) {
    if (key.startsWith(scoped)) store.delete(key);
  }
}
