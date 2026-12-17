import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { pwaPrecachePlugin } from "./scripts/build-pwa.mjs";
export default defineConfig({
  plugins: [react(), pwaPrecachePlugin()],
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
