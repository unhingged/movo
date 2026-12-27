import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const movo = process.env.MOVO ?? 'http://localhost:6686';

export default defineConfig({
  plugins: [react()],
  // Only this computer: the server accepts no other name either
  server: { host: 'localhost', port: Number(process.env.PORT ?? 5173), strictPort: true, proxy: { '/api': movo, '/live': { target: movo, ws: true } } },
  // The server's rules allow files of its own only, so nothing may be written into the page or into another file
  build: { outDir: '../server/Movo.Server/wwwroot', emptyOutDir: true, assetsInlineLimit: 0 },
});
