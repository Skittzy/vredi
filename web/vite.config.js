import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// --host so a phone on the same wi-fi can reach it. the demo runs on a phone.
export default defineConfig({
  plugins: [react()],
  server: { host: true, proxy: { '/api': 'http://localhost:8000' } },
})
