import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",

  fullyParallel: true,

  reporter: "list",

  use: {
    baseURL: "http://localhost:5173",
    browserName: "chromium",
    channel: "chrome",
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },

  webServer: {
    command: "npm run dev -- --port 5173 --strictPort",

    env: {
      VITE_USE_FIREBASE_EMULATORS: "true",
    },

    url: "http://localhost:5173",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
