import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  choices,
  list,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

export interface LinkDebugLogEntry {
  at: number
  pluginServerId?: string
  pluginId?: string
  outcome: "complete" | "failed" | "pending" | "requeued"
  url?: string
  requestId?: string
  errorCode?: string
  detail?: string
  httpStatus?: number
  nodeCount?: number
  durationMs?: number
  attempt?: number
}

export const linkDebugLogEntrySchema: Decoder<LinkDebugLogEntry> = struct({
  at: numeric,
  pluginServerId: optional(text),
  pluginId: optional(text),
  outcome: choices(["complete", "failed", "pending", "requeued"]),
  url: optional(text),
  requestId: optional(text),
  errorCode: optional(text),
  detail: optional(text),
  httpStatus: optional(numeric),
  nodeCount: optional(numeric),
  durationMs: optional(numeric),
  attempt: optional(numeric),
})

export const linkDebugLogSchema = struct({
  entries: list(linkDebugLogEntrySchema),
})
