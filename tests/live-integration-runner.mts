import { createClient } from "@supabase/supabase-js";
import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Load .env.local without printing any values
const envContent = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
const env: Record<string, string> = {};
for (const line of envContent.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const idx = trimmed.indexOf("=");
  if (idx === -1) continue;
  env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
}

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const PUBLIC_KEY = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const AUTH_SECRET = env.AUTH_DERIVATION_SECRET;

if (!SUPABASE_URL || !PUBLIC_KEY || !SERVICE_KEY || !AUTH_SECRET || AUTH_SECRET.length < 32) {
  throw new Error("Required .env.local variables are missing or AUTH_DERIVATION_SECRET < 32 chars.");
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function derivePw(userId: string, pin: string): string {
  return createHmac("sha256", AUTH_SECRET).update(`${userId}:${pin}`).digest("base64url");
}

function runScrypt(pin: string, salt: Buffer): Promise<Buffer> {
  return new Promise((res, rej) => {
    scryptCallback(pin, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k)));
  });
}

async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const dk = await runScrypt(pin, salt);
  return `scrypt$v1$${salt.toString("hex")}$${dk.toString("hex")}`;
}

async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [, , saltHex, keyHex] = stored.split("$");
  const dk = await runScrypt(pin, Buffer.from(saltHex!, "hex"));
  return timingSafeEqual(dk, Buffer.from(keyHex!, "hex"));
}

const results: Array<{ id: string; status: "PASS" | "FAIL"; detail: string }> = [];
function record(id: string, ok: boolean, detail: string) {
  results.push({ id, status: ok ? "PASS" : "FAIL", detail });
  if (!ok) {
    console.error(`[FAIL] ${id}: ${detail}`);
  } else {
    console.log(`[PASS] ${id}: ${detail}`);
  }
}

async function createAndSignInTestUser(username: string, displayName: string, pin: string) {
  const email = `${username}@users.groupsplit.local`;
  const tempPw = `${randomBytes(16).toString("hex")}`;
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password: tempPw,
    email_confirm: true,
    user_metadata: { display_name: displayName, username },
  });
  if (createErr || !created.user) throw new Error(`createUser failed for ${username}: ${createErr?.message}`);
  const userId = created.user.id;
  const derivedPw = derivePw(userId, pin);
  const pinHash = await hashPin(pin);

  const { error: pwErr } = await admin.auth.admin.updateUserById(userId, { password: derivedPw });
  if (pwErr) throw pwErr;
  const { error: profErr } = await admin.from("profiles").insert({
    id: userId, username, display_name: displayName, default_currency: "LKR",
  });
  if (profErr) throw profErr;
  const { error: credErr } = await admin.from("credentials").insert({
    user_id: userId, pin_hash: pinHash, failed_attempts: 0, locked_until: null,
  });
  if (credErr) throw credErr;

  const client = createClient(SUPABASE_URL, PUBLIC_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: signInErr } = await client.auth.signInWithPassword({ email, password: derivedPw });
  if (signInErr) throw signInErr;
  return { userId, username, email, client };
}

async function main() {
  const suffix = randomBytes(3).toString("hex");
  const alicePin = "7392";
  const bobPin = "8461";

  // TEST 1: Registration, login, wrong PIN atomic counter
  const alice = await createAndSignInTestUser(`qa_alice_${suffix}`, "QA Alice", alicePin);
  const bob = await createAndSignInTestUser(`qa_bob_${suffix}`, "QA Bob", bobPin);
  record("T1.1_REGISTER_ALICE", Boolean(alice.userId), `created id=${alice.userId}`);
  record("T1.2_REGISTER_BOB", Boolean(bob.userId), `created id=${bob.userId}`);

  // Verify wrong PIN fails verification & atomic RPC increments failed_attempts
  const { data: aliceCred } = await admin.from("credentials").select("pin_hash, failed_attempts").eq("user_id", alice.userId).single();
  const wrongValid = await verifyPin("1111", aliceCred!.pin_hash);
  const { data: failRow } = await admin.rpc("record_failed_pin_attempt", { p_user_id: alice.userId, p_max_attempts: 5, p_lockout_minutes: 15 });
  const incCount = Array.isArray(failRow) ? failRow[0]?.failed_attempts : null;
  record("T1.3_WRONG_PIN_ATOMIC", !wrongValid && incCount === 1, `verifyPin=false, failed_attempts=${incCount}`);
  // Reset counter after check
  await admin.from("credentials").update({ failed_attempts: 0, locked_until: null }).eq("user_id", alice.userId);

  // TEST 2: Group management & admin-only invite code
  const { data: grpRows, error: grpErr } = await alice.client.rpc("create_group", {
    p_name: "GroupSplit Live Test",
    p_category: "Friends",
    p_description: "Automated live integration test group",
  });
  const groupId = Array.isArray(grpRows) ? grpRows[0]?.id : null;
  const inviteCode = Array.isArray(grpRows) ? grpRows[0]?.invite_code : null;
  record("T2.1_CREATE_GROUP", !grpErr && Boolean(groupId) && typeof inviteCode === "string" && inviteCode.length === 8, `groupId=${groupId}, codeLen=${inviteCode?.length}`);

  const { data: aliceRoleRow } = await alice.client.from("group_members").select("role").eq("group_id", groupId).eq("user_id", alice.userId).single();
  record("T2.2_CREATOR_IS_ADMIN", aliceRoleRow?.role === "admin", `role=${aliceRoleRow?.role}`);

  const { data: aliceCode, error: aliceCodeErr } = await alice.client.rpc("get_group_invite_code", { p_group_id: groupId });
  record("T2.3_ADMIN_READ_INVITE", !aliceCodeErr && aliceCode === inviteCode, `matched=${aliceCode === inviteCode}`);

  const { data: joinedGroupId, error: joinErr } = await bob.client.rpc("join_group_by_invite_code", { code: inviteCode });
  record("T2.4_BOB_JOIN_GROUP", !joinErr && joinedGroupId === groupId, `joinedGroupId=${joinedGroupId}`);

  // Security: Bob must NOT read invite_code directly or via RPCs
  const { error: bobColErr } = await bob.client.from("groups").select("invite_code").eq("id", groupId);
  record("T2.5_BOB_DENIED_INVITE_COL", Boolean(bobColErr), `err=${bobColErr?.message ?? "NONE"}`);

  const { error: bobGetRpcErr } = await bob.client.rpc("get_group_invite_code", { p_group_id: groupId });
  record("T2.6_BOB_DENIED_INVITE_RPC", Boolean(bobGetRpcErr), `err=${bobGetRpcErr?.message ?? "NONE"}`);

  const { error: bobRotRpcErr } = await bob.client.rpc("rotate_group_invite_code", { p_group_id: groupId });
  record("T2.7_BOB_DENIED_ROTATE_RPC", Boolean(bobRotRpcErr), `err=${bobRotRpcErr?.message ?? "NONE"}`);

  // TEST 3: Hangout & LKR 2,500 expense split equally
  const { data: hangoutId, error: hErr } = await alice.client.rpc("create_hangout", {
    p_group_id: groupId,
    p_title: "Test Dinner",
    p_description: "Live QA dinner",
    p_occurred_on: "2026-12-23",
    p_location: "Colombo",
    p_participant_ids: [alice.userId, bob.userId],
  });
  record("T3.1_CREATE_HANGOUT", !hErr && Boolean(hangoutId), `hangoutId=${hangoutId}`);

  const { data: expenseId, error: eErr } = await alice.client.rpc("create_expense", {
    p_hangout_id: hangoutId,
    p_title: "Dinner Bill",
    p_amount_lkr_minor: 250000,
    p_paid_by: alice.userId,
    p_incurred_on: "2026-12-23",
    p_description: "Split equally",
    p_participant_ids: [alice.userId, bob.userId],
  });
  record("T3.2_CREATE_EXPENSE", !eErr && Boolean(expenseId), `expenseId=${expenseId}`);

  const { data: initialDebt } = await bob.client.rpc("get_pairwise_outstanding_minor", {
    p_group_id: groupId, p_from_user_id: bob.userId, p_to_user_id: alice.userId,
  });
  const { data: aliceOwes } = await alice.client.rpc("get_pairwise_outstanding_minor", {
    p_group_id: groupId, p_from_user_id: alice.userId, p_to_user_id: bob.userId,
  });
  record("T3.3_INITIAL_BALANCE", Number(initialDebt) === 125000 && Number(aliceOwes) === 0, `bobOwes=${initialDebt}, aliceOwes=${aliceOwes}`);

  // TEST 4: Partial payment claim LKR 500 -> pending -> confirm -> remaining LKR 750
  const { data: claim1Id, error: c1Err } = await bob.client.rpc("claim_payment", {
    p_group_id: groupId, p_to_user_id: alice.userId, p_amount_lkr_minor: 50000, p_hangout_id: hangoutId, p_reference_note: "Cash partial",
  });
  record("T4.1_CLAIM_500", !c1Err && Boolean(claim1Id), `settlementId=${claim1Id}`);

  const { data: debtWhilePending } = await bob.client.rpc("get_pairwise_outstanding_minor", {
    p_group_id: groupId, p_from_user_id: bob.userId, p_to_user_id: alice.userId,
  });
  record("T4.2_PENDING_NO_BALANCE_CHANGE", Number(debtWhilePending) === 125000, `bobOwes=${debtWhilePending}`);

  // Security: Bob must NOT confirm his own claim
  const { error: bobSelfConfirmErr } = await bob.client.rpc("respond_to_payment_claim", {
    p_settlement_id: claim1Id, p_decision: "confirmed", p_note: null,
  });
  record("T4.3_DEBTOR_CANNOT_SELF_CONFIRM", Boolean(bobSelfConfirmErr), `err=${bobSelfConfirmErr?.message ?? "NONE"}`);

  const { data: aliceNotifs } = await alice.client.from("notifications").select("id, type").eq("settlement_id", claim1Id);
  record("T4.4_CREDITOR_NOTIFIED", Boolean(aliceNotifs?.some((n) => n.type === "payment_requested")), `count=${aliceNotifs?.length}`);

  const { data: decision1, error: confErr } = await alice.client.rpc("respond_to_payment_claim", {
    p_settlement_id: claim1Id, p_decision: "confirmed", p_note: "Received cash",
  });
  const { data: debtAfterConfirm } = await bob.client.rpc("get_pairwise_outstanding_minor", {
    p_group_id: groupId, p_from_user_id: bob.userId, p_to_user_id: alice.userId,
  });
  record("T4.5_CONFIRM_500_UPDATES_BALANCE", !confErr && decision1 === "confirmed" && Number(debtAfterConfirm) === 75000, `decision=${decision1}, bobOwes=${debtAfterConfirm}`);

  // Duplicate confirmation must fail
  const { error: dupConfErr } = await alice.client.rpc("respond_to_payment_claim", {
    p_settlement_id: claim1Id, p_decision: "confirmed", p_note: null,
  });
  record("T4.6_DUPLICATE_CONFIRM_BLOCKED", Boolean(dupConfErr), `err=${dupConfErr?.message ?? "NONE"}`);

  // TEST 5: Rejection (LKR 250) & Cancellation (LKR 100)
  const { data: claim2Id } = await bob.client.rpc("claim_payment", {
    p_group_id: groupId, p_to_user_id: alice.userId, p_amount_lkr_minor: 25000, p_hangout_id: hangoutId, p_reference_note: "Test reject",
  });
  await alice.client.rpc("respond_to_payment_claim", {
    p_settlement_id: claim2Id, p_decision: "rejected", p_note: "Not received",
  });
  const { data: debtAfterReject } = await bob.client.rpc("get_pairwise_outstanding_minor", {
    p_group_id: groupId, p_from_user_id: bob.userId, p_to_user_id: alice.userId,
  });
  record("T5.1_REJECT_250_NO_CHANGE", Number(debtAfterReject) === 75000, `bobOwes=${debtAfterReject}`);

  const { data: claim3Id } = await bob.client.rpc("claim_payment", {
    p_group_id: groupId, p_to_user_id: alice.userId, p_amount_lkr_minor: 10000, p_hangout_id: hangoutId, p_reference_note: "Test cancel",
  });
  const { error: cancelErr } = await bob.client.rpc("cancel_payment_claim", { p_settlement_id: claim3Id });
  const { data: debtAfterCancel } = await bob.client.rpc("get_pairwise_outstanding_minor", {
    p_group_id: groupId, p_from_user_id: bob.userId, p_to_user_id: alice.userId,
  });
  record("T5.2_CANCEL_100_NO_CHANGE", !cancelErr && Number(debtAfterCancel) === 75000, `bobOwes=${debtAfterCancel}`);

  // TEST 6: Isolation & permissions
  const { data: privGrpRows } = await alice.client.rpc("create_group", {
    p_name: "Alice Private Group", p_category: "Other", p_description: "Isolation test",
  });
  const privGroupId = Array.isArray(privGrpRows) ? privGrpRows[0]?.id : null;
  const { data: bobSeePriv } = await bob.client.from("groups").select("id, name").eq("id", privGroupId);
  record("T6.1_CROSS_GROUP_ISOLATION", (bobSeePriv?.length ?? 0) === 0, `visibleRows=${bobSeePriv?.length ?? 0}`);

  const { data: bobCreds, error: bobCredErr } = await bob.client.from("credentials").select("user_id");
  record("T6.2_CREDENTIALS_DENIED", Boolean(bobCredErr) && (bobCreds?.length ?? 0) === 0, `err=${bobCredErr?.message ?? "NONE"}`);

  const { data: bobSeeAliceNotifs } = await bob.client.from("notifications").select("id").eq("recipient_user_id", alice.userId);
  record("T6.3_NOTIFICATIONS_ISOLATED", (bobSeeAliceNotifs?.length ?? 0) === 0, `visibleRows=${bobSeeAliceNotifs?.length ?? 0}`);

  const { error: lastAdminErr } = await alice.client.from("group_members").delete().eq("group_id", privGroupId).eq("user_id", alice.userId);
  record("T6.4_LAST_ADMIN_PROTECTED", Boolean(lastAdminErr), `err=${lastAdminErr?.message ?? "NONE"}`);

  // Print created record IDs for owner cleanup decision (NOT deleted automatically)
  console.log("\n=== CREATED_TEST_RECORD_IDS ===");
  console.log(JSON.stringify({
    aliceUserId: alice.userId,
    aliceUsername: alice.username,
    bobUserId: bob.userId,
    bobUsername: bob.username,
    sharedGroupId: groupId,
    privateGroupId: privGroupId,
    hangoutId,
    expenseId,
    settlementIds: { confirmed500: claim1Id, rejected250: claim2Id, cancelled100: claim3Id },
    passed: results.filter((r) => r.status === "PASS").length,
    failed: results.filter((r) => r.status === "FAIL").length,
  }, null, 2));

  if (results.some((r) => r.status === "FAIL")) process.exit(1);
}

main().catch((err) => {
  console.error("TEST_SCRIPT_ERROR:", err?.message ?? err);
  process.exit(1);
});
