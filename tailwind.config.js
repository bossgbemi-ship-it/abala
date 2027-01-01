/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#17102B',
        plum: { DEFAULT: '#4A1FA6', bright: '#5B2BBF', soft: '#DCCFF7', wash: '#F1ECFC' },
        gold: '#FFC52E',
        alarm: '#A81232',
      },
      fontFamily: {
        display: ['"Bowlby One"', 'Impact', 'sans-serif'],
        sans: ['"Atkinson Hyperlegible"', 'Verdana', 'sans-serif'],
      },
      boxShadow: { ink: '5px 5px 0 #17102B', 'ink-sm': '3px 3px 0 #17102B' },
    },
  },
};
