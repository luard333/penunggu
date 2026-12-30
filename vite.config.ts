import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: false,
    host: true,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-vendor',
              test: /node_modules[\\/]three[\\/]/,
            },
            {
              name: 'rapier-vendor',
              test: /node_modules[\\/]@dimforge[\\/]rapier3d-compat[\\/]/,
            },
            {
              name: 'net-vendor',
              test: /node_modules[\\/](socket\.io-client|engine\.io-client|socket\.io-parser)[\\/]/,
            },
          ],
        },
      },
    },
  },
});
