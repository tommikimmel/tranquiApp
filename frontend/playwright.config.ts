import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.E2E_URL ?? 'http://localhost:5173'

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // Alto por el límite de logins del gateway: un 429 espera a que se reponga el cupo.
  timeout: 180000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    // Fase 10, T3: por defecto el stack local (Vite + gateway); en la Fase 11 se apunta a main con estas variables.
    baseURL,
    // El aviso de la política ya cerrado: es fijo y taparía botones.
    storageState: { cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: 'tranqui_aviso_politica', value: '2026-12-31' }] }] },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } }
  ]
})
