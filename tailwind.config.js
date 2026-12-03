/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: 'var(--card)',
        muted: { DEFAULT: 'var(--muted)', foreground: 'var(--muted-foreground)' },
        primary: { DEFAULT: 'var(--primary)', foreground: 'var(--primary-foreground)' },
        border: 'var(--border)',
        ring: 'var(--ring)',
        brand: { DEFAULT: 'var(--brand)', hover: 'var(--brand-hover)', text: 'var(--brand-text)' },
        gold: 'var(--gold)',
        cool: 'var(--cool)',
        danger: 'var(--danger)',
      },
      fontFamily: {
        sans: ['Satoshi', 'system-ui', 'sans-serif'],
        display: ['"Clash Display"', 'Satoshi', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
