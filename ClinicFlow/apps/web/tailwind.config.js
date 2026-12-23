/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        clinic: {
          50: "#eff8f6",
          100: "#dfeeea",
          500: "#238477",
          600: "#1f756a",
          700: "#195e56",
          900: "#173536",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(23, 53, 54, 0.04)",
      },
    },
  },
  plugins: [],
};
