import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // We register the service worker ourselves (src/registerSW.ts), and
      // only on the plain-web target — Tauri/Capacitor's WebViews have
      // been observed to break same-origin fetch() when a service worker
      // is registered inside them, and native shells don't need offline
      // caching anyway since every asset already ships on disk.
      injectRegister: null,
      // The clip itself is no longer a standalone public/ file — it's
      // imported with a `?inline` suffix and embedded as a base64 data URI
      // directly in the JS bundle (see src/assets/harikitte.mp3 usage in
      // useHarikitte.ts), so it's already covered by the default JS
      // precache pattern below with no separate entry needed.
      includeAssets: ["favicon-32.png", "favicon-16.png"],
      manifest: {
        name: "Harikitte Ikou",
        short_name: "Harikitte",
        description:
          'Plays Kitasan Black\'s "Harikitte Ikou!" call at unpredictable intervals.',
        theme_color: "#0a0a0a",
        background_color: "#0a0a0a",
        display: "standalone",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // the clip is inlined into the JS bundle (see includeAssets note
        // above), so precaching JS already covers offline playback
        globPatterns: ["**/*.{js,css,html,svg,png,ico}"],
      },
    }),
  ],
  // Tauri expects a fixed, relative-safe build output and dev server port.
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    target: "esnext",
  },
});
