import vue from '@vitejs/plugin-vue'
import { editorService } from './core/editor-service.mjs'

export default {
  plugins: [vue(), editorService()],
  server: { host: '127.0.0.1', fs: { strict: true }, watch: { ignored: ['**/dist/**', '**/.export-*/**'] } },
  build: { outDir: '.editor-dist' },
}
