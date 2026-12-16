import { defineConfig } from 'vite'

// HMR_CLIENT_PORT: set when serving through `tailscale serve` (HTTPS on 13443),
// so the live-reload websocket goes through the proxy instead of :5173.
const hmrClientPort = process.env.HMR_CLIENT_PORT ? Number(process.env.HMR_CLIENT_PORT) : undefined

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: ['.ts.net'], // tailnet MagicDNS names (dev preview over HTTPS)
    hmr: hmrClientPort ? { clientPort: hmrClientPort } : undefined,
  },
  build: { target: 'esnext' },
})
