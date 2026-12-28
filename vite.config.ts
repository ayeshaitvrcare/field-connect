import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** Serves /api from the same code that Vercel runs. */
const api = (): Plugin => ({
  name: 'local-api',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith('/api/')) return next()
      try { (await server.ssrLoadModule('/server/app.ts')).default(req, res) } catch (e) { next(e) }
    })
  },
})

export default defineConfig(({ mode }) => {
  for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), ''))) process.env[k] ??= v
  return {
    plugins: [react(), tailwindcss(), api()],
    test: { include: ['tests/**/*.test.ts'] },
  } as object
})
