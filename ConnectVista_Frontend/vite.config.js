/* global process */
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Vendor chunking. Libraries are grouped so they cache independently of app code.
// A chunk is only fetched when something that imports it is loaded, so heavy libs
// (recharts, leaflet, jspdf) stay off the initial load as long as
// they are only imported from lazy routes.
const groups = [
  ['react-vendor', ['/node_modules/react/', '/node_modules/react-dom/', '/node_modules/scheduler/']],
  ['router', ['/node_modules/react-router', '/node_modules/react-router-dom/', '/node_modules/@remix-run/']],
  ['framer-motion', ['/node_modules/framer-motion/', '/node_modules/motion-dom/', '/node_modules/motion-utils/']],
  ['charts', ['/node_modules/recharts/', '/node_modules/d3-', '/node_modules/victory-vendor/', '/node_modules/recharts-scale/', '/node_modules/decimal.js-light/']],
  ['maps', ['/node_modules/leaflet/', '/node_modules/react-leaflet/', '/node_modules/@react-leaflet/']],
  ['pdf', ['/node_modules/jspdf/', '/node_modules/jspdf-autotable/', '/node_modules/html2canvas/', '/node_modules/canvg/', '/node_modules/dompurify/', '/node_modules/fflate/']],
  ['socket', ['/node_modules/socket.io-client/', '/node_modules/engine.io-client/', '/node_modules/socket.io-parser/', '/node_modules/engine.io-parser/']],
]

// https://vite.dev/config/
// Replaces %SITE_URL% / %API_ORIGIN% in index.html at build/dev time.
function htmlEnv(env) {
  const site = (env.VITE_SITE_URL || 'https://connectvista.vercel.app').replace(/[/]$/, '')
  let api = 'http://localhost:5000'
  try { api = new URL(env.VITE_API_URL || api).origin } catch { /* keep default */ }
  return {
    name: 'html-env',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', site).replaceAll('%API_ORIGIN%', api),
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), htmlEnv(loadEnv(mode, process.cwd(), 'VITE_'))],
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
          for (const [name, needles] of groups) {
            if (needles.some((n) => p.includes(n))) return name
          }
          return undefined
        },
      },
    },
  },
}))
