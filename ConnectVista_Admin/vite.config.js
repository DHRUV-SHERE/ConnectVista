import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Replaces %API_ORIGIN% in index.html (preconnect hint) from VITE_API_URL.
function htmlEnv(env) {
  let api = 'http://localhost:5000'
  try { api = new URL(env.VITE_API_URL || api).origin } catch { /* keep default */ }
  return { name: 'html-env', transformIndexHtml: (html) => html.replaceAll('%API_ORIGIN%', api) }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), htmlEnv(loadEnv(mode, process.cwd(), 'VITE_'))],
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true
      }
    }
  },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    cssCodeSplit: true,
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const p = id.split(String.fromCharCode(92)).join('/')
          // Keep Vite/Rollup helpers in the eager vendor chunk; otherwise they land in a
          // heavy lazy chunk (charts/pdf) and force it to load on every page.
          if (p.includes('vite/preload-helper') || p.includes('commonjsHelpers') || p.includes('vite/modulepreload-polyfill')) return 'react-vendor'
          if (!p.includes('/node_modules/')) return undefined
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(p)) return 'react-vendor'
          if (p.includes('/node_modules/react-router')) return 'router'
          if (p.includes('/node_modules/framer-motion/') || p.includes('/node_modules/motion-')) return 'framer-motion'
          if (/\/node_modules\/(recharts|d3-|victory-vendor|recharts-scale|decimal\.js-light)/.test(p)) return 'charts'
          return undefined
        },
      },
    },
  },
}))
