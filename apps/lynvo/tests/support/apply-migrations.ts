import { applyD1Migrations } from "cloudflare:test"
import type { D1Migration } from "cloudflare:test"
import { env } from "cloudflare:workers"

declare global {
  namespace Cloudflare {
    interface Env {
      readonly TEST_MIGRATIONS: Array<D1Migration>
    }
  }
}

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
