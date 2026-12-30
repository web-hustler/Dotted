import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0A0A0B',
        surface: '#121215',
        elevated: '#1A1A1F',
        border: '#24242B',
        'text-primary': '#F4F4F5',
        'text-secondary': '#A1A1AA',
        accent: {
          DEFAULT: '#6366F1',
          text: '#A5B4FC',
          fill: '#4F46E5',
        },
        status: {
          open: '#F59E0B',
          resolved: '#10B981',
          conflict: '#EF4444',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        panel: '10px',
        card: '8px',
        control: '6px',
      },
    },
  },
  plugins: [],
} satisfies Config;
