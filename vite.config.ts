import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [sveltekit()],

  // DuckDB-WASM ships binary WASM assets that must not be inlined.
  // The worker URL blob pattern used in duckdb.ts requires this header
  // so the browser can create SharedArrayBuffer-backed Workers from blobs.
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },

  // Tell Vite not to try to bundle DuckDB-WASM — it loads itself via dynamic import.
  optimizeDeps: {
    exclude: ['@duckdb/duckdb-wasm'],
  },

  // Ensure WASM files are served with the correct MIME type.
  assetsInclude: ['**/*.wasm'],
})
