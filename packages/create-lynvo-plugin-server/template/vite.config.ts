import { cloudflare } from "@cloudflare/vite-plugin"
import { defineConfig } from "vite"
import type { Plugin } from "vite"

const DEVELOPER_ROUTES = /cdn-cgi|__debug/i

const hideDeveloperRoutes: Plugin = {
  name: "hide-developer-routes",
  enforce: "pre",
  configurePreviewServer: ({ middlewares }) => {
    middlewares.use((request, response, next) => {
      if (DEVELOPER_ROUTES.test(request.url ?? "")) {
        response.statusCode = 404
        response.end()
        return
      }
      next()
    })
  },
}

export default defineConfig(({ mode }) => {
  const isTunnel = mode === "tunnel"
  if (isTunnel) {
    process.env.X_LOCAL_EXPLORER = "false"
  }
  return {
    preview: { allowedHosts: [".trycloudflare.com"] },
    plugins: [
      hideDeveloperRoutes,
      cloudflare(isTunnel ? { tunnel: true, inspectorPort: false } : {}),
    ],
  }
})
