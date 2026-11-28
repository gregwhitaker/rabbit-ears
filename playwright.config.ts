import {defineConfig} from "@playwright/test";
import {resolve} from "node:path";

export default defineConfig({
  testDir: "./tests",
  testIgnore: "**/pages/**",
  timeout: 45_000,
  use: {baseURL: "http://127.0.0.1:4175", viewport: {width: 1200, height: 800}, launchOptions: {args: ["--mute-audio"]}},
  webServer: [{
    command: "npm run dev -- --port 4175 --strictPort",
    url: "http://127.0.0.1:4175",
    env: {RABBIT_EARS_FOLDER: resolve("tests")},
    reuseExistingServer: !process.env.CI
  }, {
    command: "npm run build && npm run preview -- --port 4176 --strictPort",
    url: "http://127.0.0.1:4176",
    env: {RABBIT_EARS_FOLDER: resolve("apps/web/public/demo")},
    reuseExistingServer: !process.env.CI
  }]
});
