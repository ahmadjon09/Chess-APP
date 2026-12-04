/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'] },
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        obsidian: {
          950: '#080B12',
          900: '#0D131F',
          800: '#141C2B',
          700: '#1C273B',
        },
        registan: {
          gold: '#E5B85B',
          emerald: '#10B981',
          teal: '#14B8A6',
        },
      },
      boxShadow: {
        apk: '0 12px 36px -8px rgba(0, 0, 0, 0.55)',
      },
    },
  },
  plugins: [],
};
