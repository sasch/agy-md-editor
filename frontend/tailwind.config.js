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
        workspace: {
          bg: '#18181b',
          surface: '#27272a',
          border: '#3f3f46',
          hover: '#3f3f46',
          text: '#f4f4f5',
          muted: '#a1a1aa',
          accent: '#3b82f6',
        }
      }
    },
  },
  plugins: [],
}
