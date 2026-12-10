import tsParser from '@typescript-eslint/parser'
import vueParser from 'vue-eslint-parser'

import { rules } from './rules.mjs'

export default [
  {
    ignores: ['**/dist/**', '**/build/**', '**/coverage/**', '**/.output/**', '**/.nuxt/**', '**/.next/**', '**/*.d.ts'],
  },
  {
    files: ['**/*.{js,mjs,cjs,jsx}'],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    rules,
  },
  {
    files: ['**/*.{ts,mts,cts,tsx}'],
    languageOptions: { parser: tsParser },
    rules,
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: { parser: { js: 'espree', ts: tsParser, tsx: tsParser } },
    },
    rules,
  },
]
