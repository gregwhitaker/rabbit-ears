import {defineConfig} from "@playwright/test";

const baseURL = "http://127.0.0.1:4177/rabbit-ears/";

export default defineConfig({
  use: {baseURL},
  webServer: {
    command: "npm run preview -- --mode pages --base /rabbit-ears/ --port 4177 --strictPort",
    url: baseURL
  }
});
