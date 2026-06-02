import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Prompt rather than auto-reload: a silent reload could interrupt
      // fast session entry. The app shows an "update available" toast instead.
      registerType: 'prompt',
      injectRegister: 'auto',
      includeAssets: ['vite.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'Poker Bankroll Minder',
        short_name: 'Bankroll Minder',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#09090B',
        theme_color: '#09090B',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // Precache the built app shell; offline navigations fall back to it.
        // env-config.js is excluded — it is runtime-injected and must always
        // be fetched fresh so Dockhand credentials are never stale-cached.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        globIgnores: ['**/env-config.js'],
        navigateFallback: '/index.html',
        // Never serve the Supabase auth callback from cache.
        navigateFallbackDenylist: [/^\/auth/, /^\/api/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: /\/env-config\.js$/,
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: {
        // Keep the SW disabled in `vite dev` so it never serves stale HMR assets.
        enabled: false,
      },
    }),
  ],
  server: {
    host: true,
    allowedHosts: ['pbm.perkinslab.com'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
