import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2,ttf}'],
        globIgnores: [
          '**/DevLabRoutes-*.js',
          '**/DevLabRoutes-*.css',
          '**/ProviderMockWorkspace-*.js',
          '**/ProviderMockWorkspace-*.css',
          '**/AIMockWorkbench-*.js',
          '**/AIMockWorkbench-*.css',
          '**/MedicineShareLab-*.js',
          '**/MedicineShareLab-*.css',
          '**/MarketplacePrototype-*.js',
          '**/MarketplacePrototype-*.css',
          '**/MedicineShareOperations-*.js',
          '**/MedicineShareOperations-*.css',
          '**/mockMarketplaceSafety-*.js',
          '**/providerFeatureNavigation-*.js',
        ],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
    },
  },
})
