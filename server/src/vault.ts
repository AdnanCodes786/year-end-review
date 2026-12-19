import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { config } from "./config.js";

/** Encrypts workspaces (AES-256-GCM) with a key derived from AUTH_SECRET, bound to the owner's uid. */
const key = (): Buffer => Buffer.from(hkdfSync("sha256", config.authSecret, "", "engineering360-workspace", 32));

export function seal(uid: string, value: unknown): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(uid));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

/** Throws if the data is damaged, belongs to another user or was encrypted with another AUTH_SECRET. */
export function unseal<T>(uid: string, raw: Buffer): T {
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12)).setAAD(Buffer.from(uid));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")) as T;
}
