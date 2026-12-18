import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // The waitlist posts to the same newsletter endpoint as log; vercel.json rewrites it in production.
  server: { proxy: { '/api/kit/subscribe': { target: 'https://listeningkit.com', changeOrigin: true } } },
})
