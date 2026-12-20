import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        gold: {
          50: "#FBF8EB",
          100: "#F5ECCD",
          200: "#EAD69A",
          300: "#DFBE66",
          400: "#D4AF37",
          500: "#C59824",
          600: "#A4781B",
          700: "#7E5917",
        },
        obsidian: {
          800: "#1D2028",
          900: "#12141A",
          950: "#0A0B0E",
        },
      },
    },
  },
  plugins: [],
};
export default config;
