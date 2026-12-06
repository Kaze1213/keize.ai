export interface EnvStatus {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  providers: {
    google: boolean;
    openai: boolean;
    anthropic: boolean;
  };
  redisConfigured: boolean;
  razorpayConfigured: boolean;
  missingRequired: string[];
  anyProviderConfigured: boolean;
}

export function getEnvStatus(): EnvStatus {
  const supabaseUrl = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim());
  const supabaseAnon = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim());
  const supabaseService = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

  const google = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());
  const openai = Boolean(process.env.OPENAI_API_KEY?.trim());
  const anthropic = Boolean(process.env.ANTHROPIC_API_KEY?.trim());

  const redisConfigured = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );

  const razorpayConfigured = Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() &&
      process.env.RAZORPAY_KEY_SECRET?.trim()
  );

  const missingRequired: string[] = [];
  if (!supabaseUrl) missingRequired.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!supabaseAnon) missingRequired.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!supabaseService) missingRequired.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!google && !openai && !anthropic) {
    missingRequired.push("GOOGLE_GENERATIVE_AI_API_KEY (or OPENAI_API_KEY / ANTHROPIC_API_KEY)");
  }

  return {
    supabaseConfigured: supabaseUrl && supabaseAnon,
    supabaseAdminConfigured: supabaseUrl && supabaseService,
    providers: { google, openai, anthropic },
    redisConfigured,
    razorpayConfigured,
    missingRequired,
    anyProviderConfigured: google || openai || anthropic,
  };
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const adminList = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return adminList.includes(email.toLowerCase());
}

export function getGlobalDailySpendLimitUsd(): number {
  const raw = Number(process.env.GLOBAL_DAILY_SPEND_LIMIT_USD ?? "50");
  return Number.isFinite(raw) && raw > 0 ? raw : 50;
}
