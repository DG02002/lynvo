interface FetchBinding {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

interface NamespaceBinding {
  getByName(name: string): FetchBinding
}

interface TestBindings {
  AUTH_RATE_LIMITER?: {
    getByName(key: string): {
      fetch(input: string, init?: RequestInit): Promise<Response>
    }
  }
  DB?: D1Database
  ENVIRONMENT?: string
  LYNVO_NO_AUTH?: string
  MANAGED_PLUGIN_SERVER_API_KEY?: string
  LYNVO_PLUGIN_SERVER?: FetchBinding
  PLUGIN_SERVER_CREDENTIAL_VAULT?: NamespaceBinding
  USER_REALTIME_ROOM?: NamespaceBinding
  COMMIT_HASH?: string
  SERVICE_VERSION?: string
  CF_VERSION_METADATA?: WorkerVersionMetadata
}

export const testBindings = (bindings: TestBindings): Env => bindings as Env
