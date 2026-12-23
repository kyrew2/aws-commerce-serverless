import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Para desenvolver contra a API publicada: API_URL=https://xxxx.cloudfront.net npm run dev
  server: process.env.API_URL
    ? { proxy: { '/api': { target: process.env.API_URL, changeOrigin: true } } }
    : undefined,
})
