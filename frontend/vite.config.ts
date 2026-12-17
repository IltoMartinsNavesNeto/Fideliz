import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'icons/logo-carimbo.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Fideliz — Cartão Fidelidade',
        short_name: 'Fideliz',
        description: 'Seus cartões fidelidade em um só lugar.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        // Roxo da estrela do Carimbo: o texto branco da barra de status fica legível (~6:1).
        // Coral com texto branco ficaria abaixo de 3:1.
        theme_color: '#6C3CE1',
        background_color: '#F6F4FC',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/icons/icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/v1\//],
        // Nada da API vai para o cache do aparelho: só os arquivos do app.
        runtimeCaching: [],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: { '/v1': { target: 'http://127.0.0.1:3333' } },
  },
});
