/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "sans-serif"],
        display: ["Manrope", "sans-serif"]
      },
      colors: {
        midnight: "#080d18",
        glass: "rgba(18, 29, 48, 0.62)",
        aqua: "#65e5d2",
        electric: "#70a7ff"
      },
      boxShadow: {
        glow: "0 0 42px rgba(91, 190, 220, 0.12)"
      }
    }
  },
  plugins: []
};
