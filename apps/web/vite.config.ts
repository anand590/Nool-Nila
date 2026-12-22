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
        // Only publish the legacy photograph referenced by the bundled catalogue.
        const photo = "bde0c1c9-154f-4051-91bd-07a9973c7df6.jpg";
        await fs.mkdir(new URL("./dist/uploads/", import.meta.url), { recursive: true });
        await fs.copyFile(new URL("../api/public/uploads/" + photo, import.meta.url),
          new URL("./dist/uploads/" + photo, import.meta.url));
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
