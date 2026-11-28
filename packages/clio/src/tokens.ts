import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

export interface StoredClioTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: string; // ISO
  scopes?: string[];
}

/**
 * Encrypt tokens for storage behind clio_credential_refs.secret_ref.
 * Uses AES-256-GCM. Key derived from CLIO_TOKEN_ENCRYPTION_KEY.
 */
export function encryptTokens(
  payload: StoredClioTokens,
  encryptionKey: string,
): string {
  const key = deriveKey(encryptionKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptTokens(
  blob: string,
  encryptionKey: string,
): StoredClioTokens {
  const key = deriveKey(encryptionKey);
  const buf = Buffer.from(blob, "base64url");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return JSON.parse(decrypted.toString("utf8")) as StoredClioTokens;
}

function deriveKey(secret: string): Buffer {
  return scryptSync(secret, "lawmargin-clio-v1", 32);
}
