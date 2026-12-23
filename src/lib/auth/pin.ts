import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";

if (typeof window !== "undefined") {
  throw new Error("PIN hashing utilities must only run on the server.");
}

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_COST_N = 16384;
const SCRYPT_BLOCK_SIZE_R = 8;
const SCRYPT_PARALLELIZATION_P = 1;
const HASH_VERSION = "scrypt$v1";

/**
 * Cached dummy scrypt hash used to equalize login response timing
 * when a username does not exist (prevents timing-based enumeration).
 */
let cachedDummyHashPromise: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  if (!cachedDummyHashPromise) {
    cachedDummyHashPromise = hashPin(randomBytes(16).toString("hex"));
  }
  return cachedDummyHashPromise;
}

function runScrypt(pin: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      pin,
      salt,
      SCRYPT_KEY_LENGTH,
      {
        N: SCRYPT_COST_N,
        r: SCRYPT_BLOCK_SIZE_R,
        p: SCRYPT_PARALLELIZATION_P,
      },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      },
    );
  });
}

/**
 * Hashes a user-chosen PIN with a random 16-byte salt using scrypt.
 * Format: `scrypt$v1$<hex-salt>$<hex-derived-key>`
 */
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const derivedKey = await runScrypt(pin, salt);
  return `${HASH_VERSION}$${salt.toString("hex")}$${derivedKey.toString("hex")}`;
}

/**
 * Verifies a candidate PIN against a stored scrypt hash using constant-time comparison.
 */
export async function verifyPin(pin: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || `${parts[0]}$${parts[1]}` !== HASH_VERSION) {
    return false;
  }

  const [, , saltHex, expectedKeyHex] = parts;
  if (!saltHex || !expectedKeyHex) {
    return false;
  }

  const salt = Buffer.from(saltHex, "hex");
  const expectedKey = Buffer.from(expectedKeyHex, "hex");
  if (salt.length === 0 || expectedKey.length !== SCRYPT_KEY_LENGTH) {
    return false;
  }

  const derivedKey = await runScrypt(pin, salt);
  return timingSafeEqual(derivedKey, expectedKey);
}

/**
 * Runs a full scrypt verification against a random dummy hash and always returns false.
 * Call when a login username does not exist to keep latency comparable to real lookups.
 */
export async function verifyDummyPin(pin: string): Promise<false> {
  const dummyHash = await getDummyHash();
  await verifyPin(pin, dummyHash);
  return false;
}

/**
 * Generates a cryptographically secure temporary password strictly within
 * Supabase Auth / bcrypt's 72-character maximum (24 bytes -> 32 base64url chars,
 * 192 bits of entropy). Replaced immediately with the HMAC-derived secret.
 */
export function generateTemporaryAuthPassword(): string {
  return randomBytes(24).toString("base64url");
}

/**
 * Derives a high-entropy internal password for Supabase Auth using HMAC-SHA256
 * with a server-only secret (`AUTH_DERIVATION_SECRET`).
 * Produces 43 base64url characters (well within bcrypt's 72-character limit).
 * This ensures raw low-entropy PINs are never sent directly as Supabase passwords.
 */
export function deriveInternalAuthPassword(
  userId: string,
  pin: string,
  serverSecret: string,
): string {
  if (!serverSecret || serverSecret.length < 32) {
    throw new Error("AUTH_DERIVATION_SECRET must be at least 32 characters.");
  }

  return createHmac("sha256", serverSecret)
    .update(`${userId}:${pin}`)
    .digest("base64url");
}
