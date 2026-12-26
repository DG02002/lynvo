import {
  choices,
  fields,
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
  isCompatibleProtocolVersion,
  NODE_IDENTITY_ERROR,
  PROTOCOL_VERSION,
} from "./models.js"
import type {
  GroupNode,
  MediaNode,
  NodeIdentity,
  PlayableNode,
  ResolvableNode,
} from "./models.js"

export const pluginServerMatcherSchema = struct({
  hosts: requiredList(text),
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
  isCompatibleProtocolVersion,
  `protocolVersion must be a ${PROTOCOL_VERSION.split(".")[0]}.x version`
)
export const pluginServerManifestSchema = struct({
  protocolVersion: protocolVersionSchema,
  pluginServerId: nonempty,
  displayName: nonempty,
  homepage: optional(httpsUrlSchema),
  auth: struct({
    type: literal("bearer"),
  }),
  usage: struct({
    endpoint: literal("/usage"),
  }).fallback(() => ({ endpoint: "/usage" as const })),
  matchers: requiredList(pluginServerMatcherSchema),
  features: struct({
    password: flag.fallback(() => false),
    lazyNodes: flag.fallback(() => false),
    basicAuth: flag.fallback(() => false),
    discovery: flag.fallback(() => false),
  }),
  extensions: fields.fallback(() => ({})),
})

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

export const discoverRequestSchema = struct({
  url: urlStringSchema,
  basicAuth: optional(
    struct({
      username: text,
      password: text,
    })
  ),
})

export const discoverResponseSchema = union([
  struct({ matched: literal(false) }),
  struct({
    matched: literal(true),
    pluginId: nonempty,
    confidence: choices(["pattern", "verified"]),
  }),
])

export const pluginMetadataSchema = struct({
  id: nonempty,
  displayName: nonempty,
  description: optional(nonempty),
  homepage: optional(httpsUrlSchema),
  hasIcon: optional(flag),
  iconUrl: optional(iconUrlSchema),
  status: optional(choices(["active", "maintenance", "degraded", "down"])),
  version: optional(text),
  routesToPluginId: optional(nonempty),
  matchStrategy: optional(choices(["static", "probe"])),
  usageMultiplier: optional(multiplier),
  proxyCreditUsage: optional(nonempty),
  hosts: list(text).fallback(() => []),
  matchers: optional(list(pluginServerMatcherSchema)),
  credential: optional(
    struct({
      kind: choices(["domain-password", "http-basic"]),
      scope: literal("domain"),
      required: flag,
    })
  ),
})

export const lynvoPluginCatalogSchema = struct({
  plugins: list(pluginMetadataSchema).fallback(() => []),
  proxyProvider: optional(literal("scrape-do")),
})

const baseNodeFields = {
  id: optional(text),
  label: text,
  badge: optional(text),
  size: optional(text),
  sourceName: optional(text),
  extensions: optional(fields),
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
  expirySource: optional(
    choices(["signed-url", "expires-header", "cache-control"])
  ),
  status: optional(choices(["up", "down", "unknown"])),
  rangeRequest: optional(choices(["supported", "unsupported", "unknown"])),
})

export const mediaNodeSchema: Decoder<MediaNode> = union([
  groupNodeSchema,
  resolvableNodeSchema,
  playableNodeSchema,
])

export const extractPendingSchema = struct({
  retryAfterSeconds: positive,
  resumeNodeId: optional(nonempty),
})

export const extractUsageDeltaSchema = list(
  struct({
    id: nonempty,
    used: nonnegative,
    unit: optional(text),
  })
)

export const extractSuccessSchema = struct({
  plugin: struct({
    pluginServerId: text,
    displayName: text,
    pluginId: optional(text),
    pluginName: optional(text),
    pluginIconUrl: optional(iconUrlSchema),
    pageTitle: optional(text),
    audio: optional(text),
  }),
  nodes: list(mediaNodeSchema),
  extensions: fields.fallback(() => ({})),
  pending: optional(extractPendingSchema),
  usageDelta: optional(extractUsageDeltaSchema),
})

export const extractErrorSchema = struct({
  ok: literal(false),
  error: struct({
    code: choices(ERROR_CODES),
    message: text,
    retryAfterSeconds: optional(numeric),
  }),
  extensions: fields.fallback(() => ({})),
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
