export function databaseUrl(env = process.env) {
  if (env.SUPABASE_DB_URL?.trim()) return env.SUPABASE_DB_URL;
  if (env.SUPABASE_DB_TEMPLATE && env.SUPABASE_DB_PASSWORD) {
    return env.SUPABASE_DB_TEMPLATE.replace('[YOUR-PASSWORD]', encodeURIComponent(env.SUPABASE_DB_PASSWORD));
  }
}

export function databaseOptions(env = process.env) {
  const connection = databaseUrl(env);
  if (!connection) throw Error('Set SUPABASE_DB_URL or complete the local SUPABASE_DB_PASSWORD in .env.');
  let url;
  try {
    url = new URL(connection);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
        !url.username || !url.password || url.hash || url.pathname.length < 2 ||
        /^\[YOUR-(DATABASE-)?PASSWORD\]$/i.test(decodeURIComponent(url.password))) throw Error();
    // Pass explicit options so URI query parameters cannot disable TLS verification.
    const ca = env.SUPABASE_DB_CA?.replaceAll('\\n', '\n').trim();
    return {
      host: url.hostname, port: Number(url.port || 5432),
      user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
      max: 1, connectionTimeoutMillis: 10000,
    };
  } catch {
    throw Error('Invalid Supabase PostgreSQL URI. Check the password placeholder and URL encoding.');
  }
}
