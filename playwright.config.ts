import { defineConfig } from '@playwright/test'

const free = { reuseExistingServer: false, timeout: 60_000 }
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 1, // cada teste abre até 5 janelas do Chrome; em paralelo elas disputam a máquina
  timeout: 120_000,
  expect: { timeout: 8_000 },
  use: { baseURL: 'http://localhost:5174', channel: 'chrome', viewport: { width: 360, height: 740 }, trace: 'retain-on-failure' },
  webServer: [
    { ...free, command: 'node dev/server.ts', env: { E2E: '1', PORT: '8788' }, port: 8788 },
    { ...free, command: 'node node_modules/vite/bin/vite.js build --outDir .dev-data/e2e --emptyOutDir --logLevel error && node node_modules/vite/bin/vite.js preview --outDir .dev-data/e2e --port 5174 --strictPort', env: { VITE_API_URL: 'http://localhost:8788/api' }, port: 5174 },
  ],
})
