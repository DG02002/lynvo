import {
  list,
  numeric,
  record,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { useSyncExternalStore } from "react"
import { serverProblemSchema } from "~shared/server-pick"

import { readStorageJson, writeStorageItem } from "~/lib/browser-storage"
import { createExternalStore } from "~/lib/external-store"

const STORAGE_KEY = "lynvo-link-failures:v1"
const MAX_FAILURES = 100
const FORGET_AFTER_MS = 30 * 24 * 60 * 60 * 1000
const RETRY_AFTER_MS = 12 * 60 * 60 * 1000

const linkFailureSchema = struct({
  message: text,
  failedAt: numeric,
  problems: list(serverProblemSchema),
})

export type LinkFailure = typeof linkFailureSchema.Type

type LinkFailures = Readonly<Record<string, LinkFailure>>

const keepNewest = (failures: LinkFailures): LinkFailures =>
  Object.fromEntries(
    Object.entries(failures)
      .filter(([, { failedAt }]) => Date.now() - failedAt < FORGET_AFTER_MS)
      .toSorted(([, first], [, second]) => second.failedAt - first.failedAt)
      .slice(0, MAX_FAILURES)
  )

const linkFailuresStore = createExternalStore<LinkFailures>(
  keepNewest(readStorageJson(STORAGE_KEY, record(linkFailureSchema)) ?? {})
)

const setFailures = (failures: LinkFailures): void => {
  linkFailuresStore.set(failures)
  writeStorageItem(STORAGE_KEY, JSON.stringify(failures))
}

export const reportLinkFailure = (
  target: string,
  { message, problems = [] }: Partial<LinkFailure> & { message: string }
): void =>
  setFailures(
    keepNewest({
      ...linkFailuresStore.getSnapshot(),
      [target]: { message, problems, failedAt: Date.now() },
    })
  )

export const clearLinkFailure = (target: string): void => {
  const { [target]: cleared, ...others } = linkFailuresStore.getSnapshot()
  if (cleared) {
    setFailures(others)
  }
}

export const isTooSoonToRetry = (failure: LinkFailure | undefined): boolean =>
  failure !== undefined && Date.now() - failure.failedAt < RETRY_AFTER_MS

export const useLinkFailure = (
  target: string | undefined,
  otherTarget?: string
): LinkFailure | undefined => {
  const snapshot = () => {
    const failures = linkFailuresStore.getSnapshot()
    return failures[target ?? ""] ?? failures[otherTarget ?? ""]
  }
  return useSyncExternalStore(linkFailuresStore.subscribe, snapshot, snapshot)
}
