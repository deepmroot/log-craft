/** Tokens from the log site (log.listeningkit.com): Satoshi, the brand blue, squircle radii, sketch accent faces. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a' },
        ink: '#1e2126',
        craft: '#ff7a14',
        night: '#07090c',
        chalk: '#f2f1ea',
        teal: '#5fc0c0',
        navy: '#0b1e4d',
        cream: '#f2eedf',
        burn: '#ff8a3d',
      },
      fontFamily: {
        sans: ['Satoshi', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['Satoshi', 'Inter', 'system-ui', 'sans-serif'],
        scribble: ['"Rubik Scribble"', 'cursive'],
        toddler: ['"Schoolbell"', '"Finger Paint"', 'cursive'],
        hand: ['"Schoolbell"', 'cursive'],
        sketch: ['"Cabin Sketch"', 'cursive'],
      },
    },
  },
  plugins: [],
}
