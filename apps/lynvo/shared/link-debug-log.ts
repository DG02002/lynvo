import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  choices,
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
  requestId: optional(text),
  errorCode: optional(text),
  detail: optional(text),
  httpStatus: optional(numeric),
  nodeCount: optional(numeric),
  durationMs: optional(numeric),
  attempt: optional(numeric),
})

const LINK_DEBUG_LOG_ENTRY_LIMIT = 20

export const appendLinkDebugLog = (
  previous: ReadonlyArray<LinkDebugLogEntry> | undefined,
  entry: LinkDebugLogEntry
): Array<LinkDebugLogEntry> =>
  [...(previous ?? []), entry].slice(-LINK_DEBUG_LOG_ENTRY_LIMIT)
