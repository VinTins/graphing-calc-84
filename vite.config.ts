import { defineConfig } from 'vite'
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa'
import manifest from './manifest.json'

const repository = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'graphing-calc-84'

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'serve' && !isPreview ? '/' : `/${repository}/`,
  plugins: [
    VitePWA({
      manifestFilename: 'manifest.json',
      manifest: manifest as ManifestOptions,
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{html,js,mjs,css,json,png,wasm,zip,txt,woff2}'],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
      },
    }),
  ],
}))
