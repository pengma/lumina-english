import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Text",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "PingFang SC",
          "Microsoft YaHei",
          "Noto Sans SC",
          "sans-serif",
        ],
        serif: [
          "Georgia",
          "Charter",
          "Cambria",
          "Times New Roman",
          "PingFang SC",
          "Microsoft YaHei",
          "serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
