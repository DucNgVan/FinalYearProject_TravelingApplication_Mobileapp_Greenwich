/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        nomadix: {
          canvas: '#F5F6F2',
          navy: '#0E1B2C',
          teal: '#0B7A75',
          tealDark: '#0B6B67',
          tealSoft: '#E3F2F0',
          coralSoft: '#FDECE7',
          coralText: '#A8341D',
          indigoSoft: '#E8EAF8',
          indigoText: '#3B3F9E',
          amberSoft: '#FBF1D6',
          amberText: '#7A4A06',
          darkBg: '#121316',
          darkCard: '#1C1D21',
          darkBorder: '#2A2D35',
          pine: '#2E7D5B',
        },
      },
      boxShadow: {
        card: '0 8px 24px rgba(14, 27, 44, 0.06)',
        nav: '0 10px 30px rgba(14, 27, 44, 0.12)',
        popup: '0 14px 36px rgba(14, 27, 44, 0.22)',
      },
      borderRadius: {
        card: '22px',
        hero: '26px',
      },
    },
  },
  plugins: [],
};
