import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './App.css'
import App from './App.jsx'

// Dev-only Core Web Vitals logging via PerformanceObserver (no dependency).
if (import.meta.env.DEV && 'PerformanceObserver' in window) {
  const observe = (type, cb, opts = {}) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(cb)).observe({ type, buffered: true, ...opts })
    } catch { /* entry type unsupported */ }
  }
  let cls = 0
  let worst = 0
  observe('largest-contentful-paint', (e) => console.info(`[vitals] LCP: ${Math.round(e.startTime)}ms`))
  observe('layout-shift', (e) => {
    if (!e.hadRecentInput) {
      cls += e.value
      console.info(`[vitals] CLS: ${cls.toFixed(3)}`)
    }
  })
  observe('event', (e) => {
    if (e.interactionId && e.duration > worst) {
      worst = e.duration
      console.info(`[vitals] INP: ${Math.round(worst)}ms`)
    }
  }, { durationThreshold: 40 })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
