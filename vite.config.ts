import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/duck-dash/',
  plugins: [react()],
  test: { include: ['tests/unit/**/*.test.ts'] },
})
