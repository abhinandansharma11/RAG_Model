/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'forest': '#0f3d2e',
        'cream': '#faf3e0',
        'coral': '#ff6f61', // coral-pinkish
      },
      fontFamily: {
        serif: ['"Playfair Display"', 'serif'],
        mono: ['"Fira Code"', 'monospace'],
        sans: ['"Inter"', 'sans-serif'], // fallback
      },
      animation: {
        'pulse-ring': 'pulse-ring 2s cubic-bezier(0.215, 0.61, 0.355, 1) infinite',
        'marquee': 'marquee 15s linear infinite',
        'fade-slide-up': 'fade-slide-up 0.3s ease-out forwards',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(1)', opacity: '0.8' },
          '100%': { transform: 'scale(1.5)', opacity: '0' },
        },
        'marquee': {
          '0%': { transform: 'translateX(100%)' },
          '100%': { transform: 'translateX(-100%)' },
        },
        'fade-slide-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        }
      }
    },
  },
  plugins: [],
}
