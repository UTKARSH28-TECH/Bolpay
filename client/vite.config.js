import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // /api calls go to the Express server in development, so no CORS setup is needed.
    proxy: { "/api": "http://localhost:5000" }
  },
  // Vitest runs the component tests (*.test.tsx). Plain logic tests (*.test.js) use `node --test`.
  test: {
    include: ["src/**/*.test.tsx"],
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"]
  }
});
