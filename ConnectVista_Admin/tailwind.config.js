/** @type {import('tailwindcss').Config} */
// Colours resolve to CSS variables (src/index.css) so every utility flips with
// html[data-theme="dark"]. Alpha modifiers (bg-brand/20) use color-mix.
const token = (name) => ({ opacityValue }) =>
  opacityValue === undefined || String(opacityValue) === '1' || Number.isNaN(Number(opacityValue))
    ? `var(--${name})`
    : `color-mix(in srgb, var(--${name}) ${Math.round(Number(opacityValue) * 100)}%, transparent)`;

const names = [
  'bg', 'surface', 'surface-2', 'ink', 'ink-2', 'ink-3', 'line', 'line-strong',
  'brand', 'brand-solid', 'brand-strong', 'brand-soft', 'brand-ink', 'on-brand', 'brand-sky',
  'success', 'success-soft', 'warning', 'warning-soft', 'danger', 'danger-soft', 'sun',
  'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5',
];

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: Object.fromEntries(names.map((n) => [n, token(n)])),
      fontFamily: {
        sans: ['Hanken Grotesk Variable', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['Bricolage Grotesque', 'Hanken Grotesk Variable', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        h1: ['clamp(1.5rem, 1.2rem + 1.2vw, 2rem)', { lineHeight: '1.15', letterSpacing: '-0.025em' }],
        h2: ['clamp(1.25rem, 1.05rem + 0.8vw, 1.625rem)', { lineHeight: '1.2', letterSpacing: '-0.02em' }],
        h3: ['1.0625rem', { lineHeight: '1.3', letterSpacing: '-0.01em' }],
      },
      borderRadius: {
        control: '0.5rem',
        card: '0.75rem',
        panel: '1rem',
      },
      boxShadow: {
        xs: '0 1px 2px rgb(var(--shadow-rgb) / 0.06)',
        sm: '0 1px 3px rgb(var(--shadow-rgb) / 0.08), 0 1px 2px rgb(var(--shadow-rgb) / 0.05)',
        md: '0 6px 16px -4px rgb(var(--shadow-rgb) / 0.12), 0 2px 4px rgb(var(--shadow-rgb) / 0.05)',
        lg: '0 18px 40px -12px rgb(var(--shadow-rgb) / 0.2), 0 4px 10px rgb(var(--shadow-rgb) / 0.06)',
        pop: '0 28px 70px -20px rgb(var(--shadow-rgb) / 0.35), 0 6px 16px rgb(var(--shadow-rgb) / 0.1)',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
        'out-quart': 'cubic-bezier(0.25, 1, 0.5, 1)',
      },
      keyframes: {
        'cv-rise': { from: { opacity: '0', transform: 'translateY(10px)' }, to: { opacity: '1', transform: 'none' } },
        'cv-fade': { from: { opacity: '0' }, to: { opacity: '1' } },
        'cv-pop': { from: { opacity: '0', transform: 'translateY(8px) scale(0.98)' }, to: { opacity: '1', transform: 'none' } },
        'cv-slide': { from: { transform: 'translateX(-100%)' }, to: { transform: 'none' } },
      },
      animation: {
        rise: 'cv-rise 0.45s cubic-bezier(0.16, 1, 0.3, 1) both',
        fade: 'cv-fade 0.3s ease-out both',
        pop: 'cv-pop 0.24s cubic-bezier(0.16, 1, 0.3, 1) both',
        slide: 'cv-slide 0.26s cubic-bezier(0.16, 1, 0.3, 1) both',
        'spin-slow': 'spin 1.1s linear infinite',
      },
    },
  },
  plugins: [],
};
