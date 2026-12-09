import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png', 'prompts/manifest.json'],
      manifest: {
        name: 'ASHA Vaani',
        short_name: 'ASHA Vaani',
        description: 'Voice-first field assistant for ASHA workers',
        lang: 'mr',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F6F8F7',
        theme_color: '#0D7A6F',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
        navigateFallback: '/index.html',
        // Pre-recorded prompt audio: cache on first play so prompts work offline.
        runtimeCaching: [{ urlPattern: /\/prompts\/.*\.(mp3|ogg|webm)$/, handler: 'CacheFirst', options: { cacheName: 'prompt-audio', expiration: { maxEntries: 400 } } }],
        // Background Sync: wakes the open app to flush the encrypted outbox.
        importScripts: ['sw-sync.js'],
      },
    }),
  ],
  build: { target: 'es2020', sourcemap: true, modulePreload: { polyfill: false } },
  server: { port: 5173 },
});
