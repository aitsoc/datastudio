import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [svelte({ compilerOptions: { hmr: false } })],
  resolve: { conditions: ['browser'] },
  test: { environment: 'jsdom', include: ['test/**/*.{test,spec}.ts'], exclude: ['node_modules', 'dist', 'dataset-viewer', 'hypaware', 'duckdb-wasm', 'datasets', 'hf-hub'] },
})
