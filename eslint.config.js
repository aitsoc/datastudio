import js from '@eslint/js'
import ts from 'typescript-eslint'
import svelte from 'eslint-plugin-svelte'
import svelteParser from 'svelte-eslint-parser'
import prettier from 'eslint-config-prettier'
import globals from 'globals'

export default ts.config(
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs['flat/recommended'],
  prettier,
  {
    // All source files: inject browser + ES2022 globals so DOM APIs don't trigger no-undef
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2022,
      },
    },
  },
  {
    files: ['**/*.svelte'],
    languageOptions: {
      parser: svelteParser,
      parserOptions: { parser: ts.parser },
      globals: {
        ...globals.browser,
        ...globals.es2022,
      },
    },
  },
  {
    files: ['**/*.svelte.ts', '**/*.svelte.js'],
    languageOptions: { parser: svelteParser },
  },
  {
    // Test files: add Node.js globals too
    files: ['test/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.es2022,
      },
    },
  },
  {
    ignores: [
      'dist',
      '.svelte-kit',
      'node_modules',
      'dataset-viewer',
      'hypaware',
      'duckdb-wasm',
      'datasets',
      'hf-hub',
      'mock',
      'vendor',
    ],
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off', // defensive reads of loose backend payloads
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // External hrefs (<a href="https://..."> in panels) don't need SvelteKit resolve()
      'svelte/no-navigation-without-resolve': 'off',
    },
  },
)
