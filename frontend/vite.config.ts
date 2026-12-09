import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

// modos:
//  - padrão (dev/build): fala com o FastAPI em /api (proxy no dev)
//  - mock: roda 100% no navegador com dados de exemplo (bom pra demo/vender)
//  - demo: igual ao mock, mas gera UM index.html autocontido (sem PWA)
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo'
  return {
    define: { __MOCK__: JSON.stringify(mode === 'mock' || demo) },
    plugins: [
      react(),
      demo
        ? viteSingleFile()
        : VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['favicon.svg'],
            manifest: {
              name: 'Agenda',
              short_name: 'Agenda',
              description: 'Agenda com lembretes automáticos no WhatsApp',
              lang: 'pt-BR',
              theme_color: '#8E2453',
              background_color: '#F7F3F1',
              display: 'standalone',
              orientation: 'portrait',
              start_url: '/',
              icons: [
                { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
                { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
                { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
              shortcuts: [{ name: 'Novo agendamento', url: '/#agendar' }],
            },
            workbox: { navigateFallbackDenylist: [/^\/api/] },
          }),
    ],
    // O backend FastAPI NÃO tem o prefixo /api (em produção o Caddy remove com handle_path).
    // No dev, removemos /api aqui para bater com o backend em http://localhost:8000.
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:8000',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
      },
    },
  }
})
