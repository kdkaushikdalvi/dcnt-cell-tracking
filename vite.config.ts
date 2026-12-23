import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

export default defineConfig({
  // HTTPS (self-signed) so phones on the LAN are allowed to use the camera.
  plugins: [react(), basicSsl()],
  server: {
    port: 5174,
    strictPort: true,
    allowedHosts: ['.loca.lt'],
    proxy: {
      // Same-origin /api → json-server, so the HTTPS page never calls plain HTTP directly.
      '/api': {
        target: 'http://localhost:3001',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
