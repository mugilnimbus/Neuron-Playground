import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '../tests',
  testMatch: 'browser.spec.ts',
  outputDir: '../var/playwright',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1440, height: 920 },
  },
  webServer: [
    {
      command:
        'npm run build:demo && uv run --project .. --no-sync python ../scripts/preview_demo.py',
      url: 'http://127.0.0.1:4173/neuron-playground/',
      reuseExistingServer: false,
    },
    {
      command:
        'npm run build:local && uv run --project .. --locked --extra cpu python ../scripts/start.py --no-browser --port 8767',
      env: { NEURON_PLAYGROUND_PROJECTS: '../var/browser-projects' },
      url: 'http://127.0.0.1:8767/api/devices',
      reuseExistingServer: false,
    },
  ],
})
