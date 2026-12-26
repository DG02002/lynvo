import {
  choices,
  list,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

const UsageMetricSchema = struct({
  id: text,
  label: text,
  used: numeric,
  limit: numeric,
  unit: text,
  period: choices(["daily", "monthly"]),
  resetsAt: text,
  pluginId: optional(text),
})

export const PluginServerUsageSchema = struct({
  pluginServerId: text,
  name: text,
  plugins: optional(
    list(
      struct({
        id: text,
        name: text,
        iconUrl: optional(text),
      })
    )
  ),
  metrics: list(UsageMetricSchema),
  error: optional(text),
})

export const LynvoUsageSnapshotSchema = struct({
  metrics: list(UsageMetricSchema),
})

export type UsageMetric = typeof UsageMetricSchema.Type
export type PluginServerUsage = typeof PluginServerUsageSchema.Type
export type LynvoUsageSnapshot = typeof LynvoUsageSnapshotSchema.Type
