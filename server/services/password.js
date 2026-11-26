// Password hashing with scrypt (a memory-hard algorithm) from Node's standard library.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
// An OWASP-recommended parameter set: N=2^15, r=8, p=3 (about 32 MiB per hash).
const PARAMS = { N: 2 ** 15, r: 8, p: 3 };
const KEY_LENGTH = 64;
const options = ({ N, r, p }) => ({ N, r, p, maxmem: 128 * N * r * 2 });

/** "scrypt$N$r$p$salt$hash", with a random salt per password. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, KEY_LENGTH, options(PARAMS));
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password, stored) {
  const [scheme, N, r, p, salt, hash] = String(stored).split("$");
  if (scheme !== "scrypt" || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scryptAsync(password, Buffer.from(salt, "base64"), expected.length, options({ N: +N, r: +r, p: +p }));
  return timingSafeEqual(actual, expected);
}

// Verified against when no account matches, so both cases take about the same time.
export const dummyHash = hashPassword(randomBytes(32).toString("base64"));
