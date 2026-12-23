import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import {
  INVITE_CODE_ALPHABET,
  generateInviteCode,
  inviteCodeSchema,
} from "../src/lib/auth/invite-code.ts";
import {
  deriveInternalAuthPassword,
  generateTemporaryAuthPassword,
  hashPin,
  verifyDummyPin,
  verifyPin,
} from "../src/lib/auth/pin.ts";
import {
  MAX_FAILED_PIN_ATTEMPTS,
  checkInviteJoinRateLimit,
  checkRateLimit,
  computeNextLockoutState,
  isAccountLocked,
  resetRateLimitKey,
} from "../src/lib/auth/rate-limit.ts";
import {
  changePinInputSchema,
  isValidInternalRedirect,
  loginInputSchema,
  normalizeUsername,
  registerInputSchema,
  setupPinInputSchema,
  updateProfileInputSchema,
  usernameToInternalEmail,
} from "../src/lib/auth/validation.ts";

const migrationSql = readFileSync(
  resolve(process.cwd(), "supabase/migrations/0001_phase2_auth_groups.sql"),
  "utf8",
);

describe("PIN hashing & verification security", () => {
  it("hashes PINs with random salt and never stores plain text", async () => {
    const hashA = await hashPin("7392");
    const hashB = await hashPin("7392");

    assert.ok(hashA.startsWith("scrypt$v1$"));
    assert.ok(!hashA.includes("7392"));
    assert.notEqual(hashA, hashB);
  });

  it("verifies valid PINs and rejects invalid PINs", async () => {
    const stored = await hashPin("48291");

    assert.equal(await verifyPin("48291", stored), true);
    assert.equal(await verifyPin("48290", stored), false);
    assert.equal(await verifyPin("4829", stored), false);
    assert.equal(await verifyPin("48291", "corrupted$hash"), false);
  });

  it("runs dummy scrypt verification for unknown usernames and always returns false", async () => {
    const result = await verifyDummyPin("7392");
    assert.equal(result, false);
  });

  it("derives deterministic high-entropy internal auth passwords per user", () => {
    const secret = "a".repeat(48);
    const p1 = deriveInternalAuthPassword("user-1", "7392", secret);
    const p1Again = deriveInternalAuthPassword("user-1", "7392", secret);
    const p2 = deriveInternalAuthPassword("user-2", "7392", secret);
    const p3 = deriveInternalAuthPassword("user-1", "7393", secret);

    assert.equal(p1, p1Again);
    assert.notEqual(p1, p2);
    assert.notEqual(p1, p3);
    assert.ok(p1.length >= 40);
    assert.ok(!p1.includes("7392"));
  });

  it("keeps temporary and derived Supabase Auth passwords within bcrypt 72-char limit", () => {
    const tempA = generateTemporaryAuthPassword();
    const tempB = generateTemporaryAuthPassword();
    assert.notEqual(tempA, tempB);
    assert.ok(tempA.length >= 32 && tempA.length <= 72, `temp length=${tempA.length}`);

    const secret = "a".repeat(48);
    const derived = deriveInternalAuthPassword("user-1", "7392", secret);
    assert.ok(derived.length >= 40 && derived.length <= 72, `derived length=${derived.length}`);
  });

  it("rejects weak server derivation secrets", () => {
    assert.throws(() => deriveInternalAuthPassword("user-1", "7392", "short"));
  });
});

describe("Auth input validation & anti-enumeration rules", () => {
  it("normalizes usernames and maps deterministic internal emails", () => {
    assert.equal(normalizeUsername("  Kavindu.P  "), "kavindu.p");
    assert.equal(
      usernameToInternalEmail("Kavindu.P"),
      "kavindu.p@users.groupsplit.local",
    );
  });

  it("accepts valid registration input and rejects weak PINs or mismatches", () => {
    assert.equal(
      registerInputSchema.safeParse({
        displayName: "Kavindu Perera",
        username: "kavindu_p",
        pin: "7392",
        confirmPin: "7392",
      }).success,
      true,
    );
    assert.equal(
      registerInputSchema.safeParse({
        displayName: "Kavindu Perera",
        username: "kavindu_p",
        pin: "1234",
        confirmPin: "1234",
      }).success,
      false,
    );
    assert.equal(
      registerInputSchema.safeParse({
        displayName: "Kavindu Perera",
        username: "kavindu_p",
        pin: "7392",
        confirmPin: "7399",
      }).success,
      false,
    );
    assert.equal(
      registerInputSchema.safeParse({
        displayName: "Kavindu Perera",
        username: "bad username!",
        pin: "7392",
        confirmPin: "7392",
      }).success,
      false,
    );
  });

  it("validates login, profile updates, and PIN changes", () => {
    assert.equal(
      loginInputSchema.safeParse({ username: "afeef", pin: "8426" }).success,
      true,
    );
    assert.equal(
      updateProfileInputSchema.safeParse({ displayName: "A" }).success,
      false,
    );
    assert.equal(
      changePinInputSchema.safeParse({
        currentPin: "7392",
        newPin: "7392",
        confirmNewPin: "7392",
      }).success,
      false,
    );
    assert.equal(
      setupPinInputSchema.safeParse({ pin: "7392", confirmPin: "7392" }).success,
      true,
    );
    assert.equal(
      setupPinInputSchema.safeParse({ pin: "1234", confirmPin: "1234" }).success,
      false,
    );
    assert.equal(
      setupPinInputSchema.safeParse({ pin: "7392", confirmPin: "7399" }).success,
      false,
    );
  });

  it("blocks open redirect URLs on login next parameter", () => {
    assert.equal(isValidInternalRedirect("/dashboard"), "/dashboard");
    assert.equal(isValidInternalRedirect("/settings"), "/settings");
    assert.equal(isValidInternalRedirect("https://evil.example"), "/dashboard");
    assert.equal(isValidInternalRedirect("//evil.example"), "/dashboard");
    assert.equal(isValidInternalRedirect(null), "/dashboard");
  });
});

describe("Invitation code CSPRNG security & validation", () => {
  it("generates unique 8+ char codes from the unambiguous alphabet", () => {
    const samples = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const code = generateInviteCode(8);
      assert.equal(code.length, 8);
      for (const ch of code) {
        assert.ok(INVITE_CODE_ALPHABET.includes(ch));
      }
      samples.add(code);
    }
    assert.equal(samples.size, 20);
  });

  it("rejects short or ambiguous invitation codes (0, O, 1, I)", () => {
    assert.equal(INVITE_CODE_ALPHABET.length, 32);
    assert.equal(inviteCodeSchema.safeParse("ABC234").success, false);
    assert.equal(inviteCodeSchema.safeParse("ABCD01IO").success, false);
    assert.equal(inviteCodeSchema.safeParse("ABCDI234").success, false);
    assert.equal(inviteCodeSchema.safeParse("ABCDO234").success, false);
    assert.equal(inviteCodeSchema.safeParse("  abcd2345  ").success, true);
  });

  it("rate-limits repeated invite code join attempts", () => {
    const userId = "test-user-invite";
    resetRateLimitKey(`invite-join:${userId}`);
    const t0 = 5_000_000;
    for (let i = 0; i < 6; i++) {
      assert.equal(checkInviteJoinRateLimit(userId, t0 + i * 100).allowed, true);
    }
    assert.equal(checkInviteJoinRateLimit(userId, t0 + 700).allowed, false);
  });
});

describe("Rate limiting & brute-force lockout", () => {
  it("throttles requests beyond maxAttempts inside window", () => {
    const key = "test:login:ip";
    resetRateLimitKey(key);
    const t0 = 1_000_000;

    assert.equal(checkRateLimit(key, { maxAttempts: 2, windowMs: 60_000, now: t0 }).allowed, true);
    assert.equal(checkRateLimit(key, { maxAttempts: 2, windowMs: 60_000, now: t0 + 100 }).allowed, true);
    const blocked = checkRateLimit(key, { maxAttempts: 2, windowMs: 60_000, now: t0 + 200 });
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterMs > 0);
    assert.equal(
      checkRateLimit(key, { maxAttempts: 2, windowMs: 60_000, now: t0 + 61_000 }).allowed,
      true,
    );
  });

  it("locks account after max consecutive invalid PIN attempts", () => {
    const now = Date.UTC(2026, 11, 23, 12, 0, 0);
    const beforeLock = computeNextLockoutState(MAX_FAILED_PIN_ATTEMPTS - 2, now);
    assert.equal(beforeLock.lockedUntil, null);

    const locked = computeNextLockoutState(MAX_FAILED_PIN_ATTEMPTS - 1, now);
    assert.ok(locked.lockedUntil !== null);
    assert.equal(isAccountLocked(locked.lockedUntil, now + 1000), true);
    assert.equal(isAccountLocked(locked.lockedUntil, now + 16 * 60 * 1000), false);
  });
});

describe("SQL migration static security invariants (0001_phase2_auth_groups.sql)", () => {
  it("defines atomic create_group RPC and removes direct client INSERT on groups", () => {
    assert.match(migrationSql, /create or replace function public\.create_group\(/i);
    assert.match(migrationSql, /values \(v_group_id, v_user_id, 'admin'\)/i);
    assert.match(migrationSql, /revoke select, insert, delete on table public\.groups from authenticated/i);
    assert.match(migrationSql, /drop policy if exists "groups_insert_authenticated"/i);
  });

  it("protects against last-admin removal/demotion with row locking and ownership transfer RPC", () => {
    assert.match(migrationSql, /create or replace function public\.prevent_last_admin_loss\(\)/i);
    assert.match(migrationSql, /for update;/i);
    assert.match(migrationSql, /create or replace function public\.transfer_group_ownership\(/i);
  });

  it("restricts profile updates to safe columns and enforces immutability trigger", () => {
    assert.match(migrationSql, /grant update \(display_name, avatar_url\) on table public\.profiles to authenticated/i);
    assert.match(migrationSql, /create or replace function public\.enforce_profile_immutable_fields\(\)/i);
  });

  it("defines atomic server-only record_failed_pin_attempt RPC and denies credentials to clients", () => {
    assert.match(migrationSql, /create or replace function public\.record_failed_pin_attempt\(/i);
    assert.match(migrationSql, /failed_attempts = c\.failed_attempts \+ 1/i);
    assert.match(migrationSql, /revoke all on table public\.credentials from anon, authenticated/i);
    assert.match(migrationSql, /revoke all on function public\.record_failed_pin_attempt\(uuid, integer, integer\) from public, anon, authenticated/i);
  });

  it("enforces cross-group isolation via SECURITY DEFINER membership helpers", () => {
    assert.match(migrationSql, /create or replace function public\.is_group_member\(/i);
    assert.match(migrationSql, /using \(public\.is_group_member\(group_id\)\)/i);
    assert.match(migrationSql, /using \(public\.is_group_member\(id\)\)/i);
  });

  it("restricts invite_code access strictly to group admins while keeping join RPC available", () => {
    // invite_code MUST NOT appear in authenticated SELECT column grant on public.groups
    const selectGrantMatch = migrationSql.match(
      /grant select \(([^)]+)\)\s+on table public\.groups to authenticated/i,
    );
    assert.ok(selectGrantMatch, "Expected column-level SELECT grant on public.groups");
    assert.ok(
      !selectGrantMatch[1].includes("invite_code"),
      "invite_code must never be granted for SELECT to regular authenticated users",
    );

    // Admin-only retrieval and rotation RPCs must check is_group_admin()
    assert.match(
      migrationSql,
      /create or replace function public\.get_group_invite_code\([\s\S]*?is_group_admin\(p_group_id\)/i,
    );
    assert.match(
      migrationSql,
      /create or replace function public\.rotate_group_invite_code\([\s\S]*?is_group_admin\(p_group_id\)/i,
    );
    assert.match(
      migrationSql,
      /grant execute on function public\.join_group_by_invite_code\(text\) to authenticated/i,
    );
    assert.match(
      migrationSql,
      /constraint groups_invite_code_format check \(invite_code ~ '\^\[A-HJ-NP-Z2-9\]\{8,12\}\$'\)/i,
    );
    assert.match(
      migrationSql,
      /if v_clean_code !~ '\^\[A-HJ-NP-Z2-9\]\{8,12\}\$' then/i,
    );
    assert.match(
      migrationSql,
      /create extension if not exists pgcrypto with schema extensions;/i,
    );
    assert.match(
      migrationSql,
      /create or replace function public\.generate_invite_code\([\s\S]*?from pg_catalog\.pg_extension e[\s\S]*?execute format\('select %I\.gen_random_bytes\(\$1\)', v_ext_schema\)/i,
    );
  });
});
