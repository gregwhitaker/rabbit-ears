import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import {localFolders} from "./server/localFolders";

export default defineConfig(({mode}) => ({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: mode === "pages" ? "./" : "/",
  plugins: [mode !== "pages" && localFolders(fileURLToPath(new URL("../../videos", import.meta.url))), react()],
  server: {host: "127.0.0.1"},
  preview: {host: "127.0.0.1"}
}));
