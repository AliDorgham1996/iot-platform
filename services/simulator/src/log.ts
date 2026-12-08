// Minimal structured logger: one JSON object per line on stdout/stderr. Never pass secrets in fields.
type Level = 'info' | 'warn' | 'error';

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ time: new Date().toISOString(), level, component: 'simulator', msg, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}
