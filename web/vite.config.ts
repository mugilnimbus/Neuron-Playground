import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? './' : '/',
  publicDir: '../assets',
  server: { host: '127.0.0.1' },
}))
