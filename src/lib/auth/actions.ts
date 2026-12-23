"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  deriveInternalAuthPassword,
  generateTemporaryAuthPassword,
  hashPin,
  verifyDummyPin,
  verifyPin,
} from "@/lib/auth/pin";
import {
  checkRateLimit,
  isAccountLocked,
  resetRateLimitKey,
} from "@/lib/auth/rate-limit";
import {
  GENERIC_AUTH_ERROR,
  GENERIC_LOCKOUT_ERROR,
  GENERIC_RATE_LIMIT_ERROR,
  changePinInputSchema,
  isValidInternalRedirect,
  loginInputSchema,
  registerInputSchema,
  setupPinInputSchema,
  updateProfileInputSchema,
  usernameToInternalEmail,
} from "@/lib/auth/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getServerSupabaseEnv,
  isSupabasePublicConfigured,
  isSupabaseServerConfigured,
} from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ActionState {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
}

const NOT_CONFIGURED_MESSAGE =
  "Authentication backend is not configured yet. Set Supabase environment variables in .env.local to enable accounts.";

async function getClientIp(): Promise<string> {
  const hdrs = await headers();
  const forwarded = hdrs.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return hdrs.get("x-real-ip") ?? "unknown";
}

function mapZodFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

export async function registerAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseServerConfigured()) {
    return { status: "error", message: NOT_CONFIGURED_MESSAGE };
  }

  const parsed = registerInputSchema.safeParse({
    displayName: formData.get("displayName"),
    username: formData.get("username"),
    pin: formData.get("pin"),
    confirmPin: formData.get("confirmPin"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      fieldErrors: mapZodFieldErrors(parsed.error.issues),
    };
  }

  const ip = await getClientIp();
  const rateCheck = checkRateLimit(`register:${ip}`, {
    maxAttempts: 6,
    windowMs: 60_000,
  });
  if (!rateCheck.allowed) {
    return { status: "error", message: GENERIC_RATE_LIMIT_ERROR };
  }

  const { displayName, username, pin } = parsed.data;
  const email = usernameToInternalEmail(username);
  const admin = createSupabaseAdminClient();
  const { authDerivationSecret } = getServerSupabaseEnv();

  // Check duplicate username
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  if (existingProfile) {
    return {
      status: "error",
      message: "That username is already taken. Try a different one.",
      fieldErrors: { username: "Username is already taken." },
    };
  }

  // Create Supabase Auth user with temporary CSPRNG password (<= 72 chars for bcrypt),
  // then replace immediately with HMAC-SHA256(userId:pin) (43 chars).
  const tempPassword = generateTemporaryAuthPassword();
  const { data: createdUser, error: createUserError } =
    await admin.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { display_name: displayName, username },
    });

  if (createUserError || !createdUser.user) {
    return {
      status: "error",
      message: "Unable to create your account right now. Please try again.",
    };
  }

  const userId = createdUser.user.id;

  try {
    const derivedPassword = deriveInternalAuthPassword(
      userId,
      pin,
      authDerivationSecret,
    );
    const pinHash = await hashPin(pin);

    const { error: pwUpdateError } = await admin.auth.admin.updateUserById(
      userId,
      { password: derivedPassword },
    );
    if (pwUpdateError) throw pwUpdateError;

    const { error: profileInsertError } = await admin.from("profiles").insert({
      id: userId,
      username,
      display_name: displayName,
      default_currency: "LKR",
    });
    if (profileInsertError) throw profileInsertError;

    const { error: credInsertError } = await admin.from("credentials").insert({
      user_id: userId,
      pin_hash: pinHash,
      failed_attempts: 0,
      locked_until: null,
    });
    if (credInsertError) throw credInsertError;

    const supabase = await createSupabaseServerClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password: derivedPassword,
    });

    if (signInError) {
      return {
        status: "success",
        message: "Account created! Please sign in with your username and PIN.",
      };
    }
  } catch {
    // Roll back partially created auth user to prevent orphaned accounts
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    return {
      status: "error",
      message: "Unable to complete registration. Please try again.",
    };
  }

  redirect("/dashboard");
}

export async function loginAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseServerConfigured()) {
    return { status: "error", message: NOT_CONFIGURED_MESSAGE };
  }

  const nextPath = isValidInternalRedirect(
    typeof formData.get("next") === "string"
      ? (formData.get("next") as string)
      : null,
  );

  const parsed = loginInputSchema.safeParse({
    username: formData.get("username"),
    pin: formData.get("pin"),
  });

  if (!parsed.success) {
    return { status: "error", message: GENERIC_AUTH_ERROR };
  }

  const { username, pin } = parsed.data;
  const ip = await getClientIp();
  const ipLimit = checkRateLimit(`login:ip:${ip}`, {
    maxAttempts: 12,
    windowMs: 60_000,
  });
  const userLimit = checkRateLimit(`login:user:${username}`, {
    maxAttempts: 8,
    windowMs: 60_000,
  });

  if (!ipLimit.allowed || !userLimit.allowed) {
    return { status: "error", message: GENERIC_RATE_LIMIT_ERROR };
  }

  const admin = createSupabaseAdminClient();
  const { authDerivationSecret } = getServerSupabaseEnv();

  const { data: profile } = await admin
    .from("profiles")
    .select("id, username")
    .eq("username", username)
    .maybeSingle();

  if (!profile) {
    // Equalize response timing with a dummy scrypt verification to prevent enumeration
    await verifyDummyPin(pin);
    return { status: "error", message: GENERIC_AUTH_ERROR };
  }

  const { data: credential } = await admin
    .from("credentials")
    .select("pin_hash, failed_attempts, locked_until")
    .eq("user_id", profile.id)
    .maybeSingle();

  if (!credential) {
    await verifyDummyPin(pin);
    return { status: "error", message: GENERIC_AUTH_ERROR };
  }

  if (isAccountLocked(credential.locked_until)) {
    return { status: "error", message: GENERIC_LOCKOUT_ERROR };
  }

  const isPinValid = await verifyPin(pin, credential.pin_hash);
  if (!isPinValid) {
    // Atomic server-side increment prevents concurrent requests bypassing 5-attempt lockout
    const { data: failureRows } = await admin.rpc("record_failed_pin_attempt", {
      p_user_id: profile.id,
      p_max_attempts: 5,
      p_lockout_minutes: 15,
    });
    const updated = Array.isArray(failureRows) ? failureRows[0] : null;
    const lockedUntil = updated?.locked_until ?? null;

    return {
      status: "error",
      message: lockedUntil ? GENERIC_LOCKOUT_ERROR : GENERIC_AUTH_ERROR,
    };
  }

  const email = usernameToInternalEmail(profile.username);
  const derivedPassword = deriveInternalAuthPassword(
    profile.id,
    pin,
    authDerivationSecret,
  );

  const supabase = await createSupabaseServerClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password: derivedPassword,
  });

  if (signInError) {
    return { status: "error", message: GENERIC_AUTH_ERROR };
  }

  await admin
    .from("credentials")
    .update({ failed_attempts: 0, locked_until: null })
    .eq("user_id", profile.id);

  resetRateLimitKey(`login:user:${username}`);
  redirect(nextPath);
}

export async function logoutAction(): Promise<void> {
  if (isSupabasePublicConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}

export async function updateProfileAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabasePublicConfigured()) {
    return { status: "error", message: NOT_CONFIGURED_MESSAGE };
  }

  const parsed = updateProfileInputSchema.safeParse({
    displayName: formData.get("displayName"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please enter a valid display name.",
      fieldErrors: mapZodFieldErrors(parsed.error.issues),
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "error", message: "Your session has expired. Please sign in again." };
  }

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName })
    .eq("id", user.id);

  if (updateError) {
    return { status: "error", message: "Could not update profile. Please try again." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/settings");
  return { status: "success", message: "Profile updated." };
}

export async function changePinAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseServerConfigured()) {
    return { status: "error", message: NOT_CONFIGURED_MESSAGE };
  }

  const parsed = changePinInputSchema.safeParse({
    currentPin: formData.get("currentPin"),
    newPin: formData.get("newPin"),
    confirmNewPin: formData.get("confirmNewPin"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please check the highlighted PIN fields.",
      fieldErrors: mapZodFieldErrors(parsed.error.issues),
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "error", message: "Your session has expired. Please sign in again." };
  }

  const admin = createSupabaseAdminClient();
  const { authDerivationSecret } = getServerSupabaseEnv();

  const { data: credential } = await admin
    .from("credentials")
    .select("pin_hash, failed_attempts, locked_until")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!credential) {
    return { status: "error", message: "Unable to verify current PIN." };
  }

  if (isAccountLocked(credential.locked_until)) {
    return { status: "error", message: GENERIC_LOCKOUT_ERROR };
  }

  const currentValid = await verifyPin(
    parsed.data.currentPin,
    credential.pin_hash,
  );
  if (!currentValid) {
    // Atomic server-side increment prevents concurrent lockout bypass
    const { data: failureRows } = await admin.rpc("record_failed_pin_attempt", {
      p_user_id: user.id,
      p_max_attempts: 5,
      p_lockout_minutes: 15,
    });
    const updated = Array.isArray(failureRows) ? failureRows[0] : null;
    const lockedUntil = updated?.locked_until ?? null;

    return {
      status: "error",
      message: lockedUntil ? GENERIC_LOCKOUT_ERROR : "Current PIN is incorrect.",
      fieldErrors: { currentPin: "Current PIN is incorrect." },
    };
  }

  const newPinHash = await hashPin(parsed.data.newPin);
  const newDerivedPassword = deriveInternalAuthPassword(
    user.id,
    parsed.data.newPin,
    authDerivationSecret,
  );

  const { error: authPwError } = await admin.auth.admin.updateUserById(user.id, {
    password: newDerivedPassword,
  });
  if (authPwError) {
    return { status: "error", message: "Could not update PIN. Please try again." };
  }

  const { error: credUpdateError } = await admin
    .from("credentials")
    .update({
      pin_hash: newPinHash,
      failed_attempts: 0,
      locked_until: null,
      pin_updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (credUpdateError) {
    return { status: "error", message: "Could not save your new PIN. Please try again." };
  }

  return { status: "success", message: "Your PIN has been changed securely." };
}

/**
 * Mandatory first-time PIN setup for Google OAuth accounts.
 * Safely prevents duplicate credential creation and concurrent setup races
 * via PostgreSQL primary key uniqueness on `public.credentials(user_id)`.
 */
export async function setupPinAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseServerConfigured()) {
    return { status: "error", message: NOT_CONFIGURED_MESSAGE };
  }

  const nextPath = isValidInternalRedirect(
    typeof formData.get("next") === "string"
      ? (formData.get("next") as string)
      : null,
  );

  const parsed = setupPinInputSchema.safeParse({
    pin: formData.get("pin"),
    confirmPin: formData.get("confirmPin"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please check the highlighted PIN fields.",
      fieldErrors: mapZodFieldErrors(parsed.error.issues),
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login?next=/setup-pin");
  }

  const admin = createSupabaseAdminClient();
  const { authDerivationSecret } = getServerSupabaseEnv();

  // Check if a credential already exists (duplicate guard)
  const { data: existingCred } = await admin
    .from("credentials")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (existingCred) {
    redirect(nextPath);
  }

  const pinHash = await hashPin(parsed.data.pin);
  const { error: credInsertError } = await admin.from("credentials").insert({
    user_id: user.id,
    pin_hash: pinHash,
    failed_attempts: 0,
    locked_until: null,
  });

  if (credInsertError) {
    // PostgreSQL unique violation (23505) means a concurrent request already created the PIN
    if (credInsertError.code === "23505") {
      redirect(nextPath);
    }
    return {
      status: "error",
      message: "Could not save your PIN right now. Please try again.",
    };
  }

  // Keep Supabase Auth password synchronized with HMAC-derived PIN secret
  // so the user can also sign in with username + PIN if desired.
  const derivedPassword = deriveInternalAuthPassword(
    user.id,
    parsed.data.pin,
    authDerivationSecret,
  );
  await admin.auth.admin
    .updateUserById(user.id, { password: derivedPassword })
    .catch(() => undefined);

  revalidatePath("/dashboard");
  revalidatePath("/settings");
  redirect(nextPath);
}

export async function deleteAccountAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseServerConfigured()) {
    return { status: "error", message: NOT_CONFIGURED_MESSAGE };
  }

  const confirmation = String(formData.get("confirmation") ?? "").trim();
  if (confirmation !== "DELETE") {
    return {
      status: "error",
      message: "Please type DELETE in capital letters to confirm.",
      fieldErrors: { confirmation: "Type DELETE exactly to confirm." },
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "error", message: "Please sign in again before continuing." };
  }

  // Authoritative server-side zero-balance & pending-settlement pre-check
  const { loadUserLedgerSnapshot } = await import("@/lib/data/live-queries");
  const { formatLKRMinor } = await import("@/lib/domain/money");
  const snapshot = await loadUserLedgerSnapshot(user.id);

  const pendingSettlements = snapshot.settlements.filter(
    (s) =>
      s.status === "pending" &&
      (s.from_user_id === user.id || s.to_user_id === user.id),
  );
  if (pendingSettlements.length > 0) {
    return {
      status: "error",
      message: `You have ${pendingSettlements.length} pending payment claim${pendingSettlements.length === 1 ? "" : "s"}. Confirm, reject, or cancel them before deleting your account.`,
    };
  }

  if (snapshot.totalToGiveMinor > 0 || snapshot.totalToReceiveMinor > 0) {
    return {
      status: "error",
      message: `All balances must be LKR 0.00 before deleting your account. You owe ${formatLKRMinor(snapshot.totalToGiveMinor)} and are owed ${formatLKRMinor(snapshot.totalToReceiveMinor)}.`,
    };
  }

  // Call the transactional PostgreSQL RPC that atomically validates zero balances,
  // sole-admin safety, notifies all group members, removes credentials, and
  // anonymizes the profile while preserving immutable financial history.
  const { error: rpcError } = await supabase.rpc("delete_my_account", {
    p_confirmation: "DELETE",
  });

  if (rpcError) {
    const msg = rpcError.message ?? "";
    if (msg.includes("SOLE_ADMIN_GROUP")) {
      return {
        status: "error",
        message:
          "Transfer admin ownership in any multi-member group where you are the only admin before deleting your account.",
      };
    }
    if (msg.includes("PENDING_SETTLEMENTS")) {
      return {
        status: "error",
        message:
          "Confirm, reject, or cancel all pending payment claims before deleting your account.",
      };
    }
    if (msg.includes("PENDING_LOAN_REPAYMENTS")) {
      return {
        status: "error",
        message:
          "Confirm, reject, or cancel all pending loan repayments before deleting your account.",
      };
    }
    if (msg.includes("OUTSTANDING_LOANS")) {
      return {
        status: "error",
        message:
          "Settle all confirmed personal loans before deleting your account.",
      };
    }
    if (msg.includes("UNSETTLED_FRIENDS_HANGOUTS")) {
      return {
        status: "error",
        message:
          "Settle all balances from your friends-only hangouts before deleting your account.",
      };
    }
    if (msg.includes("UNSETTLED_BALANCES")) {
      return {
        status: "error",
        message:
          "All group balances must be settled to LKR 0.00 before deleting your account.",
      };
    }
    if (
      rpcError.code === "PGRST202" ||
      msg.toLowerCase().includes("could not find the function")
    ) {
      return {
        status: "error",
        message:
          "Account deletion database migration (0004_account_deletion.sql) has not been applied to Supabase yet.",
      };
    }
    return {
      status: "error",
      message: "Could not delete your account right now. Please try again.",
    };
  }

  // Permanently lock the Supabase Auth identity so neither Google nor email login works again
  const admin = createSupabaseAdminClient();
  await admin.auth.admin
    .updateUserById(user.id, { ban_duration: "876000h" })
    .catch(() => undefined);

  await supabase.auth.signOut();
  redirect("/login?account_deleted=1");
}
