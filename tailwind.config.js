/** @type {import('tailwindcss').Config} */
// DRIS geometry tokens: small, consistent corner radii.
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: { borderRadius: { sm: '2px', DEFAULT: '4px', md: '4px', lg: '4px', xl: '5px', '2xl': '6px' } } },
  plugins: [],
};
