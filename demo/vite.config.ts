import { defineConfig } from 'vite'

const BUILD_TIME = new Date().toISOString()

export default defineConfig({
  root: '.',
  base: './',
  define: {
    __BUILD_TIME__: JSON.stringify(BUILD_TIME),
    // Vue esm-bundler build expects these compile-time feature flags to be
    // injected by the bundler. Defining them silences the runtime warning and
    // enables proper tree-shaking when the demo mounts the real Vue adapter.
    __VUE_OPTIONS_API__: JSON.stringify(true),
    __VUE_PROD_DEVTOOLS__: JSON.stringify(false),
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: JSON.stringify(false),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
  },
})
