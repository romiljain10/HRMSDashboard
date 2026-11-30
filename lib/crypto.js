// Encryption for secrets stored in the database (clients' BambooHR API keys).
// AES-256-GCM with a key from CREDENTIALS_ENCRYPTION_KEY — a 32-byte value,
// given as base64 (e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`)
// or 64 hex characters. The key lives only in the environment, never in the
// database, so a leaked database dump alone can't reveal any client's key.
//
// Server-only (Node crypto).
import crypto from "node:crypto";

function getKey() {
  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      "CREDENTIALS_ENCRYPTION_KEY is not set. Generate a 32-byte key and add it to the environment variables before saving client credentials."
    );
  }
  let key;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) key = Buffer.from(raw, "hex");
  else key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("CREDENTIALS_ENCRYPTION_KEY must decode to exactly 32 bytes (base64 or 64 hex characters).");
  }
  return key;
}

/** Returns "v1.<iv>.<tag>.<ciphertext>" (all base64url). */
export function encryptSecret(plaintext) {
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const b = (buf) => buf.toString("base64url");
  return `v1.${b(iv)}.${b(tag)}.${b(ct)}`;
}

export function decryptSecret(payload) {
  const key = getKey();
  const parts = String(payload || "").split(".");
  if (parts.length !== 4 || parts[0] !== "v1") throw new Error("Stored credential is in an unknown format.");
  const [, iv, tag, ct] = parts.map((p, i) => (i === 0 ? p : Buffer.from(p, "base64url")));
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

/** Constant-time string comparison (for env-based owner credentials). */
export function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a ?? "")).digest();
  const hb = crypto.createHash("sha256").update(String(b ?? "")).digest();
  return crypto.timingSafeEqual(ha, hb);
}
