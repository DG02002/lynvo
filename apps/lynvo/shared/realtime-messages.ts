import {
  choices,
  flag,
  integer,
  list,
  literal,
  nonempty,
  nullable,
  numeric,
  optional,
  struct,
  text,
  union,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { SavedLinkApiRecordSchema } from "./api-contracts"
import { playerPreferencesSchema } from "./player-preferences"

export const receiverSchema = struct({
  id: nonempty,
  receiverId: nonempty,
  sessionId: nonempty,
  deviceName: text,
  lastActiveAt: numeric,
  controls: optional(nonempty),
})

export const settingsScopeSchema = choices([
  "plugins",
  "proxy",
  "storage",
  "player",
])

export const syncOpSchema = union([
  struct({
    kind: literal("links"),
    upsert: list(SavedLinkApiRecordSchema),
    remove: list(nonempty),
  }),
  struct({ kind: literal("clear") }),
  struct({ kind: literal("settings"), scope: settingsScopeSchema }),
  struct({ kind: literal("resync") }),
])

const syncStateSchema = union([
  struct({ kind: literal("up_to_date"), version: integer }),
  struct({
    kind: literal("delta"),
    fromVersion: integer,
    version: integer,
    ops: list(syncOpSchema),
  }),
  struct({
    kind: literal("snapshot"),
    version: integer,
    links: list(SavedLinkApiRecordSchema),
  }),
])

const remotePlaybackIntentSchema = struct({
  url: text.refine((value) => URL.canParse(value), "Invalid URL"),
  rangeRequest: choices(["supported", "unsupported", "unknown"]).fallback(
    () => "unknown"
  ),
  title: optional(text),
})

const remotePlaySchema = struct({
  commandId: nonempty,
  intent: remotePlaybackIntentSchema,
})

export const remotePlayRequestSchema = struct({
  commandId: nonempty,
  targetId: nonempty,
  intent: remotePlaybackIntentSchema,
})

export const serverMessageSchema = union([
  struct({
    type: literal("session_hello"),
    userId: nonempty,
    sessionId: nonempty,
    buildTime: text,
    playerPreferences: playerPreferencesSchema,
    receivers: list(receiverSchema),
    sync: syncStateSchema,
    pendingRemoteCommands: list(remotePlaySchema),
  }),
  struct({
    type: literal("sync.delta"),
    fromVersion: integer,
    version: integer,
    op: syncOpSchema,
  }),
  struct({
    type: literal("sync.snapshot"),
    version: integer,
    links: list(SavedLinkApiRecordSchema),
  }),
  struct({
    type: literal("remote.play"),
    commandId: nonempty,
    intent: remotePlaybackIntentSchema,
  }),
  struct({
    type: literal("remote.status"),
    commandId: nonempty,
    status: choices(["queued", "applied", "failed"]),
    error: optional(text),
  }),
  struct({
    type: literal("presence.changed"),
    receivers: list(receiverSchema),
  }),
  struct({
    type: literal("extraction.progress"),
    linkId: nonempty,
    state: choices(["running", "pending", "complete", "failed"]),
    step: text,
    resolvedCount: numeric,
  }),
])

export const clientMessageSchema = union([
  struct({ type: literal("sync.resync") }),
  struct({
    type: literal("remote.control"),
    targetId: nullable(nonempty),
  }),
  struct({ type: literal("remote.release") }),
  struct({
    type: literal("remote.ack"),
    commandId: nonempty,
    ok: flag,
    error: optional(text),
  }),
])

export type Receiver = typeof receiverSchema.Type
export type SettingsScope = typeof settingsScopeSchema.Type
export type SyncOp = typeof syncOpSchema.Type
export type SyncState = typeof syncStateSchema.Type
export type RemotePlaybackIntent = typeof remotePlaybackIntentSchema.Type
export type RemotePlayRequest = typeof remotePlayRequestSchema.Type
export type ServerMessage = typeof serverMessageSchema.Type
export type ClientMessage = typeof clientMessageSchema.Type
