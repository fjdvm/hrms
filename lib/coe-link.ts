import { createHash, randomBytes } from "node:crypto";
import { COE_LINK_DAYS } from "./coe-terms";

/** A new secure link token. Only its hash is stored, so the database never holds a usable link. */
export const newCoeToken = () => randomBytes(32).toString("base64url");
export const hashCoeToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const coeLinkExpiry = (from: Date) => new Date(from.getTime() + COE_LINK_DAYS * 24 * 60 * 60 * 1000);
export const coeLinkUrl = (token: string, origin: string) => `${origin.replace(/\/$/, "")}/coe/${token}`;
/** A token shape check before touching the database. */
export const validCoeToken = (token: unknown): token is string => typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
