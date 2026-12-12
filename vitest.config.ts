import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    include: [
      'shared/**/*.test.{ts,tsx}',
      'convex/**/*.test.{ts,tsx}',
      'src/**/*.test.{ts,tsx}',
    ],
  },
})
