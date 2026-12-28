import type { SavedLinkInteractionError } from "~/features/links/saved-link-interaction"
import type { ExtractedLink, MetaData } from "~/features/links/types"
import { createExternalStore } from "~/lib/external-store"
import type { PluginDomainSuggestion } from "~/lib/plugin-domain"

import type { OpenSelectionDialogOptions } from "./action-types"
import { HIGHLIGHT_CLEAR_DELAY_MS } from "./constants"

export interface SelectionDialogState {
  readonly open: boolean
  readonly links: Array<ExtractedLink>
  readonly meta: MetaData
  readonly originalUrl: string
  readonly existingItemId?: string
  readonly pluginDomainSuggestion?: PluginDomainSuggestion
}

export const saveInputStore = createExternalStore("")

interface SaveStatus {
  readonly isSaving: boolean
  readonly error: SavedLinkInteractionError | null
  readonly duplicateLinkId: string | null
  readonly savedLinkId: string | null
  readonly pendingLinkIds: ReadonlySet<string>
  readonly pluginDomainSuggestion: PluginDomainSuggestion | null
  readonly isAddingPluginDomain: boolean
}

const IDLE_SAVE_STATUS: SaveStatus = {
  isSaving: false,
  error: null,
  duplicateLinkId: null,
  savedLinkId: null,
  pendingLinkIds: new Set(),
  pluginDomainSuggestion: null,
  isAddingPluginDomain: false,
}

export const saveStatusStore = createExternalStore(IDLE_SAVE_STATUS)

export const updateSaveStatus = (changes: Partial<SaveStatus>): void =>
  saveStatusStore.set({ ...saveStatusStore.getSnapshot(), ...changes })

export const resetSaveStatus = (): void => saveStatusStore.set(IDLE_SAVE_STATUS)

export const clearSaveInput = (): void => {
  saveInputStore.set("")
  updateSaveStatus({ error: null, duplicateLinkId: null, savedLinkId: null })
}

export const addLinkDialogStore = createExternalStore(false)

export const openAddLinkDialog = (): void => {
  clearSaveInput()
  addLinkDialogStore.set(true)
}

export const closeAddLinkDialog = (): void => {
  addLinkDialogStore.set(false)
  clearSaveInput()
}

export const selectionDialogStore = createExternalStore<SelectionDialogState>({
  open: false,
  links: [],
  meta: {},
  originalUrl: "",
})

export const openSelectionDialog = (
  selection: OpenSelectionDialogOptions
): void => selectionDialogStore.set({ open: true, ...selection })

export const setSelectionDialogOpen = (open: boolean): void =>
  selectionDialogStore.set({
    ...selectionDialogStore.getSnapshot(),
    open,
    ...(!open && { pluginDomainSuggestion: undefined }),
  })

export const extractingItemsStore = createExternalStore<ReadonlySet<string>>(
  new Set()
)

export const isExtractingItem = (itemKey: string): boolean =>
  extractingItemsStore.getSnapshot().has(itemKey)

export const runWithExtractingItem = async <Result>(
  itemKey: string,
  task: () => Promise<Result>
): Promise<Result> => {
  extractingItemsStore.set(
    new Set(extractingItemsStore.getSnapshot()).add(itemKey)
  )
  try {
    return await task()
  } finally {
    const next = new Set(extractingItemsStore.getSnapshot())
    next.delete(itemKey)
    extractingItemsStore.set(next)
  }
}

export const highlightedLinkStore = createExternalStore<string | null>(null)

let highlightTimer: ReturnType<typeof setTimeout> | undefined

export const highlightLink = (linkId: string): void => {
  clearTimeout(highlightTimer)
  highlightedLinkStore.set(linkId)
  highlightTimer = setTimeout(
    () => highlightedLinkStore.set(null),
    HIGHLIGHT_CLEAR_DELAY_MS
  )
}
