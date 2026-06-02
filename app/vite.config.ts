import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Temporarily disable VitePWA due to Node.js 18 incompatibility with terser
    // Re-enable after upgrading to Node.js 20+
    // VitePWA({
    //   registerType: 'prompt',
    //   injectRegister: 'auto',
    //   includeAssets: ['vite.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
    //   manifest: {
    //     name: 'Poker Bankroll Minder',
    //     short_name: 'Bankroll Minder',
    //     start_url: '/',
    //     display: 'standalone',
    //     orientation: 'portrait',
    //     background_color: '#09090B',
    //     theme_color: '#09090B',
    //     icons: [
    //       { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    //       { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    //       { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    //     ],
    //   },
    //   workbox: {
    //     globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
    //     navigateFallback: '/index.html',
    //     navigateFallbackDenylist: [/^\/auth/, /^\/api/],
    //     cleanupOutdatedCaches: true,
    //     clientsClaim: true,
    //   },
    //   devOptions: {
    //     enabled: false,
    //   },
    // }),
  ],
  build: {
    // Disable minification entirely to avoid Node.js crypto issues
    minify: false,
  },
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
