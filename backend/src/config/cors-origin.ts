/**
 * CORS origin policy shared by HTTP and every Socket.IO namespace.
 *
 * `CORS_ORIGINS` is a comma-separated allowlist. Local development origins are
 * always allowed so a production value cannot accidentally lock localhost out.
 * With no value configured we reflect the request origin (`origin: true`),
 * which keeps unconfigured environments usable without hard-coding a domain.
 */
export const LOCAL_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
] as const;

export function resolveCorsOrigins(
  raw: string | undefined = process.env.CORS_ORIGINS,
): true | string[] {
  const configured = (raw ?? '')
    .split(',')
    .map((value) => value.trim().replace(/\/$/, ''))
    .filter((value) => value !== '');

  if (configured.length === 0) {
    return true;
  }

  return Array.from(new Set([...configured, ...LOCAL_CORS_ORIGINS]));
}
