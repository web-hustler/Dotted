export interface AppEnv {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  isSupabaseConfigured: boolean;
}

export function parseAppEnv(raw: Record<string, string | undefined>): AppEnv {
  const url = raw.VITE_SUPABASE_URL?.trim() || null;
  const anonKey = raw.VITE_SUPABASE_ANON_KEY?.trim() || null;
  const hasValidUrl = url !== null && /^https?:\/\/.+/.test(url);
  const isSupabaseConfigured = hasValidUrl && anonKey !== null && anonKey.length > 0;

  return {
    supabaseUrl: hasValidUrl ? url : null,
    supabaseAnonKey: anonKey,
    isSupabaseConfigured,
  };
}

export const env: AppEnv = parseAppEnv({
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
});
