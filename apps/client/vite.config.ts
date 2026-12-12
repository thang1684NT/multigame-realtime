import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000'
const clientPort = Number(process.env.VITE_PORT ?? 5173)

export default defineConfig({
  plugins: [react()],
  cacheDir: `../../.cache/vite-${clientPort}`,
  resolve: { dedupe: ['react', 'react-dom'] },
  optimizeDeps: { include: ['react', 'react-dom/client', 'react/jsx-runtime', 'motion/react'] },
  server: {
    host: '127.0.0.1',
    port: clientPort,
    strictPort: true,
    proxy: {
      '/api': apiTarget,
      '/socket.io': {
        target: apiTarget,
        ws: true,
      },
    },
  },
})
