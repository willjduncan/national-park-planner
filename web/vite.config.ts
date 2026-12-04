import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // In dev, forward /api to the local Functions host (`npm run api`).
    // In production, Static Web Apps serves the API on the same origin.
    proxy: { '/api': 'http://localhost:7071' },
  },
})
