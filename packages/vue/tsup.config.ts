import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  // esbuild needs to know how to handle JSX for Vue.
  // jsx: automatic with jsxImportSource: vue compiles <div> to vue h() calls.
  esbuildOptions(opts) {
    opts.jsx = 'automatic'
    opts.jsxImportSource = 'vue'
  },
  external: [
    'vue',
    '@mindmaplib/core',
    '@tiptap/core',
    '@tiptap/pm',
    '@tiptap/vue-3',
    '@tiptap/starter-kit',
    '@tiptap/extension-link',
    'dompurify',
    'd3-hierarchy',
  ],
  loader: {
    '.css': 'copy',
  },
  // Copy styles.css to dist so host can import @mindmaplib/vue/styles.css
  onSuccess: 'cp src/styles/styles.css dist/styles.css 2>/dev/null || true',
})
