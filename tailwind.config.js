/** @type {import('tailwindcss').Config} */
// Design tokens. src/og/card.ts repeats the main colours for the social cards.
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0B1416',
        card: '#101c1f',
        'card-2': '#16272a',
        line: 'rgba(255,255,255,0.08)',
        'line-2': 'rgba(255,255,255,0.12)',
        ink: '#e9f1f0',
        'ink-2': '#a2b7b5',
        'ink-3': '#7f9794',
        cyan: { DEFAULT: '#5FB8AE', dim: '#4d9a91' },
        mint: '#9bd6c9',
        // restrained metallic secondary (seal, ornaments, certificate number, fine rules)
        brass: { DEFAULT: '#C9A96E', dim: '#a78a52' },
        // status colors
        teal: '#56b39e',
        amber: '#d9a441',
        ember: '#d8673a',
        neutral: '#a2b7b5',
      },
      // Two families only: Sora (display + text) and JetBrains Mono (figures, addresses, labels).
      fontFamily: {
        sans: ['Sora', 'system-ui', 'sans-serif'],
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        display: ['Sora', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      // Radius scale: md 6 chips · xl 10 controls · 2xl 16 cards · 3xl 24 panels · full pills.
      borderRadius: { md: '6px', xl: '10px', '2xl': '16px', '3xl': '24px' },
      boxShadow: {
        glow: '0 1px 0 rgba(255,255,255,.07) inset, 0 8px 18px -12px rgba(0,0,0,.75)',
        pop: '0 12px 28px -16px rgba(0,0,0,.75)',
      },
      keyframes: {
        rise: { '0%': { opacity: 0, transform: 'translateY(8px)' }, '100%': { opacity: 1, transform: 'none' } },
        pulseDot: { '0%,100%': { opacity: 1 }, '50%': { opacity: 0.35 } },
        shimmer: { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
      },
      animation: {
        rise: 'rise .2s cubic-bezier(.2,.7,.2,1) both',
        pulseDot: 'pulseDot 1.8s ease-in-out infinite',
        shimmer: 'shimmer 2.2s linear infinite',
      },
    },
  },
  plugins: [],
}
