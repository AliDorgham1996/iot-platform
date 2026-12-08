// Node-RED settings for the internal integration runtime. [impl REQ-INFRA-004] [impl REQ-INFRA-005]
// Internal only (ADR-0005): bound to 127.0.0.1, admin login required, exec/file nodes removed.
// Secrets come only from environment variables set via .env.
const { createHash, timingSafeEqual } = require('node:crypto');

const ADMIN_USER = 'admin';
const adminPassword = process.env.IOTP_NODERED_ADMIN_PASSWORD || '';
const credentialSecret = process.env.IOTP_NODERED_CREDENTIAL_SECRET || '';

if (adminPassword.length < 12 || adminPassword.startsWith('CHANGE_ME')) {
  throw new Error('IOTP_NODERED_ADMIN_PASSWORD must be set (>= 12 chars). Run "make env".');
}
if (credentialSecret.length < 16 || credentialSecret.startsWith('CHANGE_ME')) {
  throw new Error('IOTP_NODERED_CREDENTIAL_SECRET must be set (>= 16 chars). Run "make env".');
}

function safeEqual(a, b) {
  const x = createHash('sha256').update(String(a)).digest();
  const y = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

module.exports = {
  uiPort: 1880,
  flowFile: 'flows.json',
  flowFilePretty: true,
  credentialSecret,

  adminAuth: {
    type: 'credentials',
    sessionExpiryTime: 8 * 60 * 60,
    users(username) {
      return Promise.resolve(username === ADMIN_USER ? { username: ADMIN_USER, permissions: '*' } : null);
    },
    authenticate(username, password) {
      const ok = safeEqual(username, ADMIN_USER) && safeEqual(password, adminPassword);
      return Promise.resolve(ok ? { username: ADMIN_USER, permissions: '*' } : null);
    },
  },

  // Remove nodes that run shell commands or touch the container file system.
  nodesExcludes: ['90-exec.js', '10-file.js'],
  // Function nodes may not load extra npm modules.
  functionExternalModules: false,
  externalModules: { palette: { allowInstall: false }, modules: { allowInstall: false } },

  diagnostics: { enabled: false },
  telemetry: { enabled: false },
  logging: { console: { level: 'info', metrics: false, audit: true } },
  editorTheme: { projects: { enabled: false }, tours: false },
};
