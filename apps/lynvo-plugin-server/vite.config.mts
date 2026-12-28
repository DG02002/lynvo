import { cloudflare } from "@cloudflare/vite-plugin"
import { createDevLogger } from "@dg02002/lynvo-plugin-server-protocol/dev-logs"
import { createLogger, defineConfig } from "vite"

export default defineConfig({
  customLogger: createDevLogger(createLogger()),
  build: { minify: true },
  server: { forwardConsole: true },
  plugins: [cloudflare()],
})
