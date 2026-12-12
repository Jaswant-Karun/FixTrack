/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#101c3a",
          900: "#17264a",
          800: "#23365f",
        },
        brand: {
          50: "#eff6ff",
          100: "#dbeafe",
          500: "#3978e8",
          600: "#2863cf",
          700: "#1d4fae",
        },
      },
      boxShadow: {
        card: "0 2px 12px rgba(16, 28, 58, 0.05)",
      },
    },
  },
  plugins: [],
};
