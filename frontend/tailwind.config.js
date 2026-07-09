/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        police: {
          50: '#f0f4fe',
          100: '#e0e9fc',
          200: '#c7daf9',
          300: '#a1c2f4',
          400: '#75a2ee',
          500: '#5280e7',
          600: '#3c63db',
          700: '#314fc9',
          800: '#2d42a4',
          900: '#283a83',
          950: '#1b2351',
        }
      }
    },
  },
  plugins: [],
}
