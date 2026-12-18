type Environment = Record<string, string | undefined>;

export function getAllowedOrigins(value = process.env.WEB_ORIGIN): string[] {
  return (value ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function validateProductionEnvironment(env: Environment = process.env) {
  if (env.NODE_ENV !== 'production') return;

  const required = [
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
    'DATABASE_URL',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'WEB_ORIGIN',
    'SUPABASE_STORAGE_BUCKET',
  ];
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length) {
    throw new Error(`Missing production environment variables: ${missing.join(', ')}`);
  }

  const access = env.JWT_ACCESS_SECRET!;
  const refresh = env.JWT_REFRESH_SECRET!;
  if (access === refresh) throw new Error('JWT access and refresh secrets must differ');
  if (access.length < 32 || refresh.length < 32) {
    throw new Error('JWT production secrets must be at least 32 characters');
  }

  for (const origin of getAllowedOrigins(env.WEB_ORIGIN)) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid WEB_ORIGIN: ${origin}`);
    }
    if (parsed.protocol !== 'https:') {
      throw new Error('Production WEB_ORIGIN must use HTTPS');
    }
  }
}
