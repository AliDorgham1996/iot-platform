// Structured JSON logs, one object per line. Never pass secrets in fields.
type Level = 'info' | 'warn' | 'error';
export function log(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ time: new Date().toISOString(), level, component: 'command', msg, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}
