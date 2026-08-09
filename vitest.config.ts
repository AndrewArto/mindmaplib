import { defineConfig } from 'vitest/config'
import vueJsx from '@vitejs/plugin-vue-jsx'

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'packages/*/src/**/*.tsx'],
      exclude: ['packages/*/src/**/index.ts', '**/*.d.ts'],
      thresholds: {
        lines: 80,
      },
    },
    // React and Vue adapter tests need jsdom; core tests work in either environment.
    // Using projects so each package can declare its own environment.
    projects: [
      {
        // Core tests: Node environment
        test: {
          name: 'core',
          include: ['packages/core/tests/**/*.test.ts'],
        },
      },
      {
        // React adapter tests: jsdom environment
        test: {
          name: 'react',
          environment: 'jsdom',
          setupFiles: ['./packages/react/tests/setup.ts'],
          include: ['packages/react/tests/**/*.test.{ts,tsx}'],
          coverage: {
            include: [
              'packages/react/src/**/*.ts',
              'packages/react/src/**/*.tsx',
            ],
          },
        },
      },
      {
        // Vue adapter tests: jsdom environment with Vue JSX transformation.
        plugins: [vueJsx()],
        test: {
          name: 'vue',
          environment: 'jsdom',
          setupFiles: ['./packages/vue/tests/setup.ts'],
          include: ['packages/vue/tests/**/*.test.{ts,tsx}'],
          coverage: {
            include: ['packages/vue/src/**/*.ts', 'packages/vue/src/**/*.tsx'],
          },
        },
      },
      {
        // Demo app shell tests: jsdom environment
        test: {
          name: 'demo',
          environment: 'jsdom',
          include: ['demo/tests/**/*.test.{ts,tsx}'],
        },
      },
      {
        // Repository release and package metadata tests: Node environment
        test: {
          name: 'release',
          include: ['tests/release/**/*.test.ts'],
        },
      },
    ],
  },
})
