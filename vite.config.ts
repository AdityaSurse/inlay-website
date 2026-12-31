import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(({ mode }) => ({
  base: "/",
  plugins: [react(), tailwindcss(), ...(mode === "single" ? [viteSingleFile()] : [])],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  build: {
    outDir: mode === "single" ? "dist-single" : "dist",
    ...(mode === "single"
      ? {}
      : {
          rollupOptions: {
            input: {
              main: path.resolve(import.meta.dirname, "index.html"),
              admin: path.resolve(import.meta.dirname, "admin/index.html"),
            },
          },
        }),
  },
}));
