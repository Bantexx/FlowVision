import { defineConfig } from 'vitest/config'

export default defineConfig({
  server: { proxy: { '/api': 'http://127.0.0.1:5070' } },
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        if (warning.code !== 'MODULE_LEVEL_DIRECTIVE' || !warning.id?.includes('node_modules')) warn(warning)
      },
    },
  },
  test: { include: ['src/**/*.test.{ts,tsx}'], coverage: { include: ['src/**/*.{ts,tsx}'], exclude: ['src/**/*.test.*'], reporter: ['text', 'lcov'] } },
})


