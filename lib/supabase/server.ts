import { createClient } from "@supabase/supabase-js";
import { Database } from "@/types/database";

function getSupabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
}

function getSupabaseAnonKey(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
}

function getServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();
}

function isValidSupabaseUrl(url: string): boolean {
  return Boolean(url && !url.includes("your-project") && url.startsWith("http"));
}

function isValidServiceRoleKey(key: string): boolean {
  return Boolean(
    key &&
      !key.includes("your-service-role") &&
      !key.includes("your-secret-key") &&
      key.length > 20
  );
}

/**
 * Avalia dinamicamente se alguma URL válida do Supabase está configurada no ambiente,
 * independentemente de ANON_KEY ou SERVICE_ROLE_KEY estarem presentes.
 */
export function hasSupabaseUrlConfig(): boolean {
  return isValidSupabaseUrl(getSupabaseUrl());
}

/**
 * Avalia dinamicamente se o cliente público (anonKey) está configurado no ambiente.
 */
export function hasSupabaseClientConfig(): boolean {
  return isValidSupabaseUrl(getSupabaseUrl()) && Boolean(getSupabaseAnonKey());
}

/**
 * Avalia dinamicamente se o cliente administrativo (service_role) está configurado no ambiente.
 * Não exige NEXT_PUBLIC_SUPABASE_ANON_KEY para funcionar em workflows/cron headless.
 */
export function hasSupabaseAdminConfig(): boolean {
  return isValidSupabaseUrl(getSupabaseUrl()) && isValidServiceRoleKey(getServiceRoleKey());
}

export const isSupabaseConfigured = hasSupabaseClientConfig();

export const isServiceRoleConfigured = hasSupabaseAdminConfig();

/**
 * Cria cliente Supabase utilizando anonKey pública (respeita regras RLS padrão)
 */
export function createServerClient() {
  if (!hasSupabaseClientConfig()) {
    return null;
  }
  return createClient<Database>(getSupabaseUrl(), getSupabaseAnonKey(), {
    auth: {
      persistSession: false,
    },
  });
}

/**
 * Cria cliente Supabase administrativo com service_role (bypassa RLS para operações internas e administrativas).
 * Retorna null explicitamente se SUPABASE_SERVICE_ROLE_KEY não estiver configurada no ambiente.
 */
export function createAdminClient() {
  if (!hasSupabaseAdminConfig()) {
    return null;
  }
  return createClient<Database>(getSupabaseUrl(), getServiceRoleKey(), {
    auth: {
      persistSession: false,
    },
  });
}
