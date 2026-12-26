/// <reference types="@cloudflare/vitest-plugin/types" />

import type { D1Migration } from "cloudflare:test"
declare global {
  namespace Cloudflare {
    interface Env {
      MIGRATION_DB: D1Database
      TEST_MIGRATIONS: Array<D1Migration>
    }
  }
}
