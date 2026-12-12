/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        wine: { DEFAULT: '#9b1d32', light: '#c0344b', deep: '#5c0f1d' },
        ink: { DEFAULT: '#0d0809', soft: '#171012', line: '#2a1d20' },
        cream: { DEFAULT: '#f4e9dc', soft: '#faf5ef', line: '#e6d6c4' },
        gold: '#d9b27c',
      },
      fontFamily: {
        display: ['Amiri', 'serif'],
        sans: ['"IBM Plex Sans Arabic"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
