import { defineConfig } from '@playwright/test';

const API_PORT = 8787;
const WEB_PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
    serviceWorkers: 'block',
    deviceScaleFactor: 2,
  },
  webServer: [
    {
      command: 'pnpm --filter @asha/api exec tsx src/server.ts',
      url: `http://localhost:${API_PORT}/healthz`,
      env: { PORT: String(API_PORT), AUTH_MODE: 'dev', REPO: 'memory', NODE_ENV: 'development', LOG_LEVEL: 'warn', PUBLIC_BASE_URL: `http://localhost:${API_PORT}`, CORS_ORIGINS: `http://localhost:${WEB_PORT}` },
      reuseExistingServer: false,
    },
    {
      command: `pnpm exec vite build && pnpm exec vite preview --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      env: { VITE_API_URL: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
