import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 3000 },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        mobile: resolve(__dirname, 'mobile.html'),
        tour: resolve(__dirname, 'tour.html'),
        groupx: resolve(__dirname, 'groupx.html'),
        childcare: resolve(__dirname, 'childcare.html'),
        help: resolve(__dirname, 'help.html'),
        upload: resolve(__dirname, 'upload.html'),
        socialUpload: resolve(__dirname, 'social-upload.html'),
        share: resolve(__dirname, 'share.html'),
        training: resolve(__dirname, 'training.html'),
        app: resolve(__dirname, 'app/index.html'),
      },
    },
  },
})
