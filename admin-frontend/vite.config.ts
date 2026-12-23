import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  envDir: "..",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    allowedHosts: true,
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
});
