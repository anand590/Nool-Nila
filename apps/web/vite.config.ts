import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "worker-routing",
      apply: "build",
      async closeBundle() {
        const fs = await import("node:fs/promises");
        await fs.rm(new URL("./dist/_redirects", import.meta.url), {
          force: true,
        });
      },
    },
  ],
  server: {
    port: 3000,
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
    },
  },
});
