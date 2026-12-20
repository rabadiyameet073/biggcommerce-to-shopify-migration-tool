import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Built files go to the repository-root public/ folder, which Vercel serves from its CDN
  // and the local FastAPI server serves in production mode.
  build: {
    outDir: '../public',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        // Keep the browser's Host so the API's same-origin (CSRF) check sees localhost:5173.
        changeOrigin: false,
      }
    }
  }
})
