import { z } from "zod";

const urlSchema = z.string().url();
const keySchema = z.string().min(10);
const secretSchema = z.string().min(32);

export interface PublicSupabaseEnv {
  url: string;
  anonKey: string;
}

export interface ServerSupabaseEnv extends PublicSupabaseEnv {
  serviceRoleKey: string;
  authDerivationSecret: string;
}

function readPublicKey(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Safely returns whether public Supabase credentials are configured.
 * Supports both Supabase's newer `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
 * and legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
 */
export function isSupabasePublicConfigured(): boolean {
  return (
    urlSchema.safeParse(process.env.NEXT_PUBLIC_SUPABASE_URL).success &&
    keySchema.safeParse(readPublicKey()).success
  );
}

/**
 * Safely returns whether full server-side auth credentials are configured.
 */
export function isSupabaseServerConfigured(): boolean {
  return (
    isSupabasePublicConfigured() &&
    keySchema.safeParse(process.env.SUPABASE_SERVICE_ROLE_KEY).success &&
    secretSchema.safeParse(process.env.AUTH_DERIVATION_SECRET).success
  );
}

export function getPublicSupabaseEnv(): PublicSupabaseEnv {
  const urlParsed = urlSchema.safeParse(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const keyParsed = keySchema.safeParse(readPublicKey());

  if (!urlParsed.success || !keyParsed.success) {
    throw new Error(
      "Supabase public environment variables are missing or invalid. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) in .env.local.",
    );
  }

  return {
    url: urlParsed.data,
    anonKey: keyParsed.data,
  };
}

export function getServerSupabaseEnv(): ServerSupabaseEnv {
  if (typeof window !== "undefined") {
    throw new Error(
      "Server-only Supabase credentials must never be accessed in browser code.",
    );
  }

  const pub = getPublicSupabaseEnv();
  const serviceKeyParsed = keySchema.safeParse(
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
  const secretParsed = secretSchema.safeParse(
    process.env.AUTH_DERIVATION_SECRET,
  );

  if (!serviceKeyParsed.success || !secretParsed.success) {
    throw new Error(
      "Server Supabase environment variables are missing or invalid. Set SUPABASE_SERVICE_ROLE_KEY and AUTH_DERIVATION_SECRET (32+ characters).",
    );
  }

  return {
    ...pub,
    serviceRoleKey: serviceKeyParsed.data,
    authDerivationSecret: secretParsed.data,
  };
}
