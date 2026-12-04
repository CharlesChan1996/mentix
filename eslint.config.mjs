import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Globals for the plugin source: Node, the web platform shared by Node and browsers,
// and the browser globals used by the plugin's panel (client.js).
const pluginGlobals = Object.fromEntries(
  [
    'process',
    'console',
    'Buffer',
    'setTimeout',
    'clearTimeout',
    'setInterval',
    'clearInterval',
    'setImmediate',
    'queueMicrotask',
    'URL',
    'URLSearchParams',
    'fetch',
    'Request',
    'Response',
    'Headers',
    'AbortController',
    'TextEncoder',
    'TextDecoder',
    'structuredClone',
    'crypto',
    'window',
    'document',
    'navigator',
    'localStorage',
    'location',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'getComputedStyle',
    'Element',
    'HTMLElement',
    'Event',
    'KeyboardEvent',
    'MutationObserver',
    'ResizeObserver',
    'EventSource',
    'FormData',
    'Blob',
    'atob',
    'btoa',
  ].map((name) => [name, 'readonly'])
);

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['plugins/**/*.js', 'plugins/**/*.mjs'],
    languageOptions: { sourceType: 'module', globals: pluginGlobals },
    rules: {
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      'no-empty': ['error', { allowEmptyCatch: true }],
      // The redaction patterns match control characters on purpose.
      'no-control-regex': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
    },
  }
);
