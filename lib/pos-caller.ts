import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();
const MIN_KEY_LENGTH = 32;

/**
 * True when the request carries the POS change-call key (`POS_SYNC_KEY`) as a bearer token. Never true when the key is unset or shorter than
 * 32 characters, so a missing or weak setting turns the route off instead of leaving it open.
 */
export function isPosCaller(request: Request): boolean {
  const key = process.env.POS_SYNC_KEY;
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  return Boolean(key && key.length >= MIN_KEY_LENGTH && given && timingSafeEqual(digest(given), digest(key)));
}
