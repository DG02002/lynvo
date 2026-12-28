import {
  choices,
  flag,
  lazy,
  list,
  literal,
  multiplier,
  nonempty,
  nonnegative,
  numeric,
  optional,
  positive,
  requiredList,
  struct,
  text,
  union,
} from "./decoder.js"
import type { Decoder } from "./decoder.js"
import {
  ERROR_CODES,
  hasNodeIdentity,
  NODE_IDENTITY_ERROR,
  PROTOCOL_VERSION,
} from "./models.js"
import type {
  ExtractSuccessResponse,
  GroupNode,
  MediaNode,
  NodeIdentity,
  PageNode,
  PlayableNode,
  PluginMetadata,
  PluginServerManifest,
  ResolvableNode,
} from "./models.js"

export const pluginServerMatcherSchema = struct({
  hosts: requiredList(nonempty),
  hostPatterns: optional(list(text)),
  pathPatterns: optional(list(text)),
  schemes: list(text).fallback(() => ["https"]),
})

const iconUrlSchema = text.refine((value) => {
  const url = URL.parse(value)
  return (
    url !== null &&
    (url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
  )
}, "Icon URLs must use HTTPS, except on loopback development hosts")
const httpsUrlSchema = text.refine(
  (value) => URL.parse(value)?.protocol === "https:",
  "Must be a valid HTTPS URL"
)
const urlStringSchema = text.refine(
  (value) => URL.canParse(value),
  "Must be a valid URL"
)
const protocolVersionSchema = text.refine(
  (version) => version === PROTOCOL_VERSION,
  `protocolVersion must be "${PROTOCOL_VERSION}"`
)
const isoTimestampSchema = text.refine(
  (value) => !Number.isNaN(Date.parse(value)),
  "Must be an ISO 8601 timestamp"
)
export const usageMetricSchema = struct({
  id: nonempty,
  label: nonempty,
  used: nonnegative,
  limit: positive,
  unit: nonempty,
  period: choices(["daily", "monthly"]),
  resetsAt: isoTimestampSchema,
  pluginId: optional(nonempty),
})

export const usageResponseSchema = struct({
  metrics: requiredList(usageMetricSchema),
})

export const verifySuccessSchema = struct({
  ok: literal(true),
})

export const verifyErrorSchema = struct({
  ok: literal(false),
  error: struct({
    code: text,
    message: text,
  }),
})

const SUPPORTED_ICON_FILE = /\.(?:webp|png|svg)$/iu

export const pluginMetadataSchema: Decoder<PluginMetadata> = struct({
  id: nonempty,
  displayName: nonempty,
  description: optional(nonempty),
  homepage: optional(httpsUrlSchema),
  iconUrl: optional(
    iconUrlSchema.refine(
      (value) => SUPPORTED_ICON_FILE.test(new URL(value).pathname),
      "Use a direct HTTPS WebP, PNG, or SVG URL."
    )
  ),
  status: choices(["active", "maintenance", "degraded", "down"]),
  version: nonempty,
  matchStrategy: optional(choices(["static", "probe"])),
  usageMultiplier: optional(multiplier),
  proxyCreditUsage: optional(nonempty),
  matchers: optional(requiredList(pluginServerMatcherSchema)),
  credential: optional(
    struct({
      kind: choices(["domain-password", "http-basic"]),
      scope: literal("domain"),
      required: flag,
    })
  ),
}).refine(
  ({ matchStrategy, matchers }) =>
    (matchStrategy === "probe") === (matchers === undefined),
  "Declare matchers, unless matchStrategy is probe."
)

export const pluginServerManifestSchema: Decoder<PluginServerManifest> = struct(
  {
    protocolVersion: protocolVersionSchema,
    pluginServerId: nonempty.refine(
      (value) => value.includes("."),
      "Use a stable namespaced id such as com.example.plugin-server to avoid collisions."
    ),
    displayName: nonempty,
    homepage: optional(httpsUrlSchema),
    features: optional(
      struct({
        basicAuth: optional(flag),
      })
    ),
    proxyProvider: optional(literal("scrape-do")),
    plugins: requiredList(pluginMetadataSchema).refine(
      (plugins) => new Set(plugins.map(({ id }) => id)).size === plugins.length,
      "Give every Plugin its own id."
    ),
  }
)

const baseNodeFields = {
  id: optional(text),
  label: text,
  badge: optional(text),
  size: optional(text),
  sourceName: optional(text),
}

const withNodeIdentity = <Value extends NodeIdentity>(
  schema: Decoder<Value>
): Decoder<Value> => schema.refine(hasNodeIdentity, NODE_IDENTITY_ERROR)
export const groupNodeSchema: Decoder<GroupNode> = struct({
  ...baseNodeFields,
  kind: literal("group"),
  selectable: flag.fallback(() => false),
  children: list(lazy((): Decoder<MediaNode> => mediaNodeSchema)),
})

export const resolvableNodeSchema: Decoder<ResolvableNode> = withNodeIdentity(
  struct({
    ...baseNodeFields,
    kind: literal("resolvable"),
    nodeUrl: optional(text),
    resourceId: optional(text),
    resolutionKind: optional(choices(["folder", "mirrors"])),
  })
)

export const playableNodeSchema: Decoder<PlayableNode> = struct({
  ...baseNodeFields,
  kind: literal("playable"),
  url: text,
  expiry: optional(numeric),
  status: optional(choices(["up", "down", "unknown"])),
  rangeRequest: optional(choices(["supported", "unsupported", "unknown"])),
  autoPick: optional(numeric),
})

export const pageNodeSchema: Decoder<PageNode> = struct({
  ...baseNodeFields,
  kind: literal("page"),
  url: urlStringSchema,
})

export const mediaNodeSchema: Decoder<MediaNode> = union([
  groupNodeSchema,
  resolvableNodeSchema,
  playableNodeSchema,
  pageNodeSchema,
])

export const extractPendingSchema = struct({
  retryAfterSeconds: positive,
  resumeNodeId: optional(nonempty),
})

export const extractSuccessSchema: Decoder<ExtractSuccessResponse> = struct({
  pluginId: optional(nonempty),
  pageTitle: optional(text),
  audio: optional(text),
  nodes: list(mediaNodeSchema),
  isIncomplete: optional(flag),
  pending: optional(extractPendingSchema),
})

export const extractErrorSchema = struct({
  ok: literal(false),
  error: struct({
    code: choices(ERROR_CODES),
    message: text,
    retryAfterSeconds: optional(numeric),
  }),
})

export const sourceInputSchema = struct({
  kind: literal("source"),
  sourceUrl: text,
})

export const nodeInputSchema = withNodeIdentity(
  struct({
    kind: literal("node"),
    nodeUrl: optional(text),
    resourceId: optional(text),
  })
)

export const extractRequestSchema = struct({
  input: union([sourceInputSchema, nodeInputSchema]),
  pluginId: optional(nonempty),
  password: optional(text),
  basicAuth: optional(
    struct({
      username: text,
      password: text,
    })
  ),
  proxy: optional(
    struct({
      provider: nonempty,
      token: nonempty,
    })
  ),
})
