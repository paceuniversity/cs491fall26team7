import react from "@vitejs/plugin-react";
import { defineConfig, configDefaults } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Mapbox GL is discovered lazily (inside a dynamic import), which means the
  // dep optimiser can miss it on a cold start and the dev server answers the
  // dep request with 404/504 - the lazy() import then rejects and the page's
  // map error boundary latches. Pre-bundling it up front keeps that from
  // happening.
  optimizeDeps: {
    include: ["mapbox-gl"],
  },

  test: {
    // The e2e suite and the Firestore rules suite both need their own servers
    // (Playwright, and the Firestore emulator at 127.0.0.1:8080), so they are
    // not part of the plain unit run.
    exclude: [...configDefaults.exclude, "e2e/**", "tests/**"],
  },
});
