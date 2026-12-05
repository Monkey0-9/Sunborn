import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        obsidian: {
          50: "#f8fafc",
          100: "#f1f5f9",
          200: "#e2e8f0",
          300: "#cbd5e1",
          400: "#94a3b8",
          500: "#64748b",
          600: "#475569",
          700: "#334155",
          800: "#1e293b",
          850: "#131b2e",
          900: "#0b1122",
          950: "#050814",
          1000: "#02040a",
        },
        cyan: {
          DEFAULT: "#f59e0b",
          glow: "#fbbf24",
          dark: "#d97706",
        },
        emerald: {
          DEFAULT: "#10b981",
          glow: "#34d399",
          neon: "#10b981",
        },
        violet: {
          DEFAULT: "#a1a1aa",
          glow: "#d4d4d8",
          neon: "#71717a",
        },
        amber: {
          DEFAULT: "#f59e0b",
          glow: "#fbbf24",
          solar: "#f59e0b",
        },
        rose: {
          DEFAULT: "#ef4444",
          glow: "#f87171",
          danger: "#ef4444",
        },
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Display",
          "Inter",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "SF Mono",
          "ui-monospace",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      animation: {
        "aurora": "aurora 60s linear infinite",
        "pulse-slow": "pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "shimmer": "shimmer 2.5s linear infinite",
        "float": "float 6s ease-in-out infinite",
        "spin-slow": "spin 20s linear infinite",
        "radar": "radar 3s ease-out infinite",
        "border-glow": "borderGlow 4s ease infinite",
      },
      keyframes: {
        aurora: {
          from: { backgroundPosition: "50% 50%, 50% 50%" },
          to: { backgroundPosition: "350% 50%, 350% 50%" },
        },
        shimmer: {
          from: { backgroundPosition: "0 0" },
          to: { backgroundPosition: "-200% 0" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-6px)" },
        },
        radar: {
          "0%": { transform: "scale(0.95)", opacity: "0.8" },
          "50%": { transform: "scale(1.8)", opacity: "0.0" },
          "100%": { transform: "scale(0.95)", opacity: "0.0" },
        },
        borderGlow: {
          "0%, 100%": { borderColor: "rgba(0, 240, 255, 0.3)" },
          "50%": { borderColor: "rgba(139, 92, 246, 0.4)" },
        },
      },
      boxShadow: {
        glow: "0 1px 3px 0 rgba(0, 0, 0, 0.45)",
        "glow-violet": "0 1px 3px 0 rgba(0, 0, 0, 0.45)",
        "glow-emerald": "0 1px 3px 0 rgba(0, 0, 0, 0.45)",
        "glow-amber": "0 1px 3px 0 rgba(0, 0, 0, 0.45)",
        "glow-rose": "0 1px 3px 0 rgba(0, 0, 0, 0.45)",
        glass: "0 1px 3px 0 rgba(0, 0, 0, 0.4)",
        "glass-elevated": "0 8px 24px -4px rgba(0, 0, 0, 0.55)",
        "inner-sheen": "inset 0 1px 0 0 rgba(255, 255, 255, 0.04)",
      },
    },
  },
  plugins: [],
};

export default config;
