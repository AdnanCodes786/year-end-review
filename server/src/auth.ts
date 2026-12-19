import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import mongoose from "mongoose";
import { z } from "zod";
import { config } from "./config.js";
import { dbEnabled } from "./db.js";
import { HttpError } from "./http.js";
import { UserModel } from "./models/user.model.js";
import { DEMO_UID, type Session, getSession } from "./session.js";

const DEV_UID = "dev";
const DEMO_EMAIL = "alex.rivera@acme.dev";

export interface AuthUser {
  uid: string;
  name: string;
  email: string;
}

export interface AuthedRequest extends Request {
  uid: string;
  email?: string;
  userName?: string;
  session?: Session;
}

interface StoredAccount {
  uid: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
}

interface TokenClaims {
  uid: string;
  name: string;
  email: string;
  exp: number;
}

export const SignupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const LoginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z.string().min(1, "Enter your password").max(128),
});

/** Used only when no database is configured. */
const memoryAccounts = new Map<string, StoredAccount>();

async function findAccount(email: string): Promise<StoredAccount | null> {
  if (!dbEnabled()) return memoryAccounts.get(email) ?? null;
  const user = await UserModel.findOne({ email }).select("+salt +passwordHash").lean();
  return user && { uid: user._id, name: user.name, email: user.email, salt: user.salt, passwordHash: user.passwordHash };
}

/** Returns false when the email is already taken. */
async function insertAccount({ uid, ...account }: StoredAccount): Promise<boolean> {
  if (!dbEnabled()) {
    if (memoryAccounts.has(account.email)) return false;
    memoryAccounts.set(account.email, { uid, ...account });
    return true;
  }
  try {
    await UserModel.create({ _id: uid, ...account, lastLoginAt: new Date() });
    return true;
  } catch (err) {
    if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) return false; // unique email index
    throw err;
  }
}

/** Runs outside the main thread, so other requests don't wait while a password is hashed. */
const scryptAsync = promisify<string, string, number, Buffer>(scrypt);

async function hashPassword(password: string, salt: string): Promise<string> {
  return (await scryptAsync(password, salt, 64)).toString("hex");
}

async function verifyPassword(password: string, salt: string, expectedHex: string): Promise<boolean> {
  const actual = Buffer.from(await hashPassword(password, salt), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function signToken(user: AuthUser): string {
  const claims: TokenClaims = { ...user, exp: Date.now() + config.tokenTtlMs };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sig = createHmac("sha256", config.authSecret).update(payload).digest("base64url");
  return `e360.${payload}.${sig}`;
}

function verifyLocalToken(token: string): AuthUser | null {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "e360") return null;
  const [, payload = "", sig = ""] = parts;
  const expected = createHmac("sha256", config.authSecret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TokenClaims;
    if (!claims.uid || typeof claims.exp !== "number" || claims.exp < Date.now()) return null;
    return { uid: claims.uid, name: claims.name, email: claims.email };
  } catch {
    return null;
  }
}

export async function registerAccount(input: z.infer<typeof SignupSchema>): Promise<{ token: string; user: AuthUser }> {
  const email = input.email.toLowerCase();
  const salt = randomBytes(16).toString("hex");
  const account: StoredAccount = {
    uid: `usr_${randomUUID()}`,
    name: input.name,
    email,
    salt,
    passwordHash: await hashPassword(input.password, salt),
  };
  if (email === DEMO_EMAIL || !(await insertAccount(account))) {
    throw new HttpError(409, "An account with this email already exists. Sign in instead.");
  }
  const user: AuthUser = { uid: account.uid, name: account.name, email: account.email };
  return { token: signToken(user), user };
}

export async function loginAccount(input: z.infer<typeof LoginSchema>): Promise<{ token: string; user: AuthUser }> {
  const email = input.email.toLowerCase();
  const account = await findAccount(email);
  if (!account || !(await verifyPassword(input.password, account.salt, account.passwordHash))) {
    throw new HttpError(401, "Incorrect email or password.");
  }
  if (dbEnabled()) await UserModel.updateOne({ _id: account.uid }, { $set: { lastLoginAt: new Date() } });
  const user: AuthUser = { uid: account.uid, name: account.name, email: account.email };
  return { token: signToken(user), user };
}

/** The shared demo account. It has no password, so it can only be opened with the demo button. */
export function loginDemoAccount(): { token: string; user: AuthUser } {
  const user: AuthUser = { uid: DEMO_UID, name: "Alex Rivera", email: DEMO_EMAIL };
  return { token: signToken(user), user };
}

function adminApp() {
  const existing = getApps()[0];
  if (existing) return existing;
  return initializeApp({ projectId: config.firebaseProjectId });
}

/** Verifies local HMAC token or Firebase ID token when auth is enabled; runs in dev mode when AUTH_MODE=off. */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const r = req as AuthedRequest;
  if (config.authMode === "off") {
    r.uid = DEV_UID;
    r.userName = "Dev Engineer";
    next();
    return;
  }
  const header = req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    next(new HttpError(401, "Sign in required"));
    return;
  }
  const local = verifyLocalToken(token);
  if (local) {
    r.uid = local.uid;
    r.email = local.email;
    r.userName = local.name;
    next();
    return;
  }
  if (config.firebaseProjectId) {
    try {
      const decoded = await getAuth(adminApp()).verifyIdToken(token);
      r.uid = decoded.uid;
      r.email = decoded.email;
      r.userName = decoded.name as string | undefined;
      next();
      return;
    } catch {
      next(new HttpError(401, "Your session expired. Please sign in again."));
      return;
    }
  }
  next(new HttpError(401, "Your session expired. Please sign in again."));
}

/** Requires a valid `x-session-id` owned by the authenticated user. */
export async function requireSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const r = req as AuthedRequest;
  const id = req.header("x-session-id") ?? "";
  const session = id ? await getSession(id, r.uid) : null;
  if (!session) {
    next(new HttpError(401, "No active session. Reload the app to start a new one."));
    return;
  }
  r.session = session;
  next();
}
