import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import {instanceMiddleware} from './server/instance.mjs'
import {tutorMiddleware} from './server/tutor.mjs'

export default defineConfig({
  plugins:[react(),tailwindcss(),{
    name:'ap-local-tutor',
    configureServer(server){
      server.middlewares.use(instanceMiddleware(server.config.root))
      server.middlewares.use(tutorMiddleware())
    },
    configurePreviewServer(server){server.middlewares.use(tutorMiddleware())},
  }],
  build:{target:'es2022'},
  optimizeDeps:{exclude:['pdfjs-dist']},
})
