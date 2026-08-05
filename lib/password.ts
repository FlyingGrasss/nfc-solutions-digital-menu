import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const HASH_PREFIX = "scrypt";
const KEY_LENGTH = 64;

export function isPasswordHash(value: string) {
  return value.startsWith(`${HASH_PREFIX}$`);
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("base64url");
  const digest = scryptSync(password, salt, KEY_LENGTH).toString("base64url");
  return `${HASH_PREFIX}$${salt}$${digest}`;
}

export function passwordsMatch(password: string, storedValue: string) {
  if (!isPasswordHash(storedValue)) {
    const left = Buffer.from(password);
    const right = Buffer.from(storedValue);
    return left.length === right.length && timingSafeEqual(left, right);
  }

  const [, salt, encodedDigest] = storedValue.split("$");
  if (!salt || !encodedDigest) return false;
  try {
    const expected = Buffer.from(encodedDigest, "base64url");
    const actual = scryptSync(password, salt, expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
