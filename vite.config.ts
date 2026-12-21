import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  test: { include: ['tests/**/*.test.ts'], globalSetup: 'tests/global-setup.ts', testTimeout: 30_000, hookTimeout: 30_000 },
})
