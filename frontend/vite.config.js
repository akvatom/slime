import { defineConfig, loadEnv } from 'vite';

function parseList(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const extraAllowedHosts = parseList(env.VITE_ALLOWED_HOSTS);
  const hmrEnabled = String(env.VITE_HMR_ENABLED || 'true').toLowerCase() !== 'false';

  const allowedHosts = Array.from(new Set([
    'localhost',
    '127.0.0.1',
    'frontend',
    'nginx',
    ...extraAllowedHosts,
  ]));

  return {
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      allowedHosts,
      hmr: hmrEnabled
        ? {
            protocol: env.VITE_HMR_PROTOCOL || undefined,
            host: env.VITE_HMR_HOST || undefined,
            clientPort: toNumber(env.VITE_HMR_CLIENT_PORT),
            port: toNumber(env.VITE_HMR_SERVER_PORT),
          }
        : false,
    },
  };
});
