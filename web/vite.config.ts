import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages serves the site under /<repo>/ — override with BASE_PATH for
// other hosts (e.g. BASE_PATH=/ for Vercel).
export default defineConfig({
  base: process.env.BASE_PATH ?? '/comc/',
  plugins: [react()],
})
