/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      typography: {
        sm: {
          css: {
            fontSize: '0.875rem',
            lineHeight: '1.7',
            'h1, h2, h3': { fontWeight: 600 },
          },
        },
      },
    },
  },
  darkMode: 'class',
  plugins: [require('@tailwindcss/typography')],
};
