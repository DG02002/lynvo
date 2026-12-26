import {
  choices,
  flag,
  list,
  literal,
  nullable,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { PluginServerUsageSchema } from "~shared/usage-contracts"

export { LynvoUsageSnapshotSchema } from "~shared/usage-contracts"
export type {
  LynvoUsageSnapshot,
  PluginServerUsage,
  UsageMetric,
} from "~shared/usage-contracts"

export const MutationResultSchema = struct({
  success: flag,
})

export type MutationResult = typeof MutationResultSchema.Type

export const VersionedMutationBodySchema = struct({
  success: flag,
  dataVersion: numeric,
})

export type VersionedMutationBody = typeof VersionedMutationBodySchema.Type

const CustomPluginServerSchema = struct({
  id: text,
  userId: text,
  baseUrl: text,
  manifest: text,
  enabled: flag,
  priority: numeric,
  verificationStatus: text,
  proxyEnabled: flag,
  lastVerifiedAt: optional(nullable(numeric)),
  lastManifestRefreshAt: optional(nullable(numeric)),
  createdAt: numeric,
  updatedAt: numeric,
})

export const CreatePluginServerPayloadSchema = struct({
  baseUrl: text,
  apiKey: text,
})

export const TogglePluginServerPayloadSchema = struct({
  enabled: flag,
})

export const SetProxyKeyPayloadSchema = struct({
  token: text,
})

export const SetProxyKeyResponseSchema = struct({
  success: flag,
  remaining: nullable(numeric),
  limit: nullable(numeric),
  dataVersion: numeric,
})

export const RefreshProxyBalanceResponseSchema = struct({
  success: flag,
  remaining: numeric,
  limit: numeric,
  checkedAt: numeric,
  dataVersion: numeric,
})

export const ProxyProviderStateSchema = struct({
  provider: literal("scrape-do"),
  hasKey: flag,
  balanceRemaining: nullable(numeric),
  balanceLimit: nullable(numeric),
  balanceCheckedAt: nullable(numeric),
})

export const CreatePluginDomainPayloadSchema = struct({
  domain: text,
  pluginServerId: text,
  pluginId: text,
  username: optional(text),
  password: optional(text),
})

export const SetCredentialPayloadSchema = struct({
  username: optional(text),
  password: text,
})

const PluginDomainSchema = struct({
  id: text,
  userId: text,
  pluginServerId: text,
  domain: text,
  pluginId: text,
  hasCredential: flag,
})

export const StorageSettingsSnapshotSchema = struct({
  enforcedBytes: numeric,
  linkBytes: numeric,
  savedLinkCount: numeric,
  averageLinkBytes: numeric,
  storageLimitBytes: numeric,
  storageWarningBytes: numeric,
  linkLimitBytes: numeric,
  retentionDays: numeric,
  retentionDayOptions: list(numeric),
  defaultRetentionDays: numeric,
  maxRetentionDays: numeric,
})

export const RetentionPreviewResponseSchema = struct({
  expiredLinkCount: numeric,
})

export const UpdateRetentionResponseSchema = struct({
  success: flag,
  deletedLinks: numeric,
  dataVersion: numeric,
})

export const ClearLinksResponseSchema = struct({
  success: flag,
  replayed: flag,
  deletedLinks: numeric,
  dataVersion: numeric,
})

export const ExtractQuerySchema = struct({
  url: text,
  pluginServerId: optional(text),
  pluginId: optional(text),
  kind: optional(choices(["source", "node"])),
})

export const ActivityPayloadSchema = struct({
  deviceName: text,
})

const UserSessionSchema = struct({
  id: text,
  deviceName: text,
  lastActiveAt: numeric,
  createdAt: numeric,
  isCurrent: flag,
})

export const DeleteAccountPayloadSchema = struct({
  confirmEmail: text,
})

export const PluginServerListSchema = list(CustomPluginServerSchema)
export const PluginServerUsageListSchema = list(PluginServerUsageSchema)
export const PluginDomainListSchema = list(PluginDomainSchema)
export const UserSessionListSchema = list(UserSessionSchema)

export type CreatePluginServerPayload =
  typeof CreatePluginServerPayloadSchema.Type
export type TogglePluginServerPayload =
  typeof TogglePluginServerPayloadSchema.Type
export type SetProxyKeyPayload = typeof SetProxyKeyPayloadSchema.Type
export type SetProxyKeyResponse = typeof SetProxyKeyResponseSchema.Type
export type RefreshProxyBalanceResponse =
  typeof RefreshProxyBalanceResponseSchema.Type
export type ProxyProviderState = typeof ProxyProviderStateSchema.Type
export type CreatePluginDomainPayload =
  typeof CreatePluginDomainPayloadSchema.Type
export type SetCredentialPayload = typeof SetCredentialPayloadSchema.Type
export type StorageSettingsSnapshot = typeof StorageSettingsSnapshotSchema.Type
export type UpdateRetentionResponse = typeof UpdateRetentionResponseSchema.Type
export type ClearLinksResponse = typeof ClearLinksResponseSchema.Type
export type ExtractQuery = typeof ExtractQuerySchema.Type
export type ActivityPayload = typeof ActivityPayloadSchema.Type
export type DeleteAccountPayload = typeof DeleteAccountPayloadSchema.Type
export type PluginServerList = typeof PluginServerListSchema.Type
export type PluginServerUsageList = typeof PluginServerUsageListSchema.Type
export type PluginDomainList = typeof PluginDomainListSchema.Type
export type UserSessionList = typeof UserSessionListSchema.Type
