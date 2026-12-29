import { createContext, useContext, useMemo } from "react"
import type { ReactNode } from "react"

import { LinkDialogs } from "~/components/links/link-dialogs"
import type { LinkItemActions } from "~/features/links/link-item-actions"

export interface SaveListSession {
  readonly actions: LinkItemActions
  readonly isLoading: boolean
  readonly shouldShowRowPosters: boolean
}

interface SaveListSessionProviderProps extends SaveListSession {
  readonly children: ReactNode
}

const SaveListSessionContext = createContext<SaveListSession | null>(null)

export const SaveListSessionProvider = ({
  children,
  actions,
  isLoading,
  shouldShowRowPosters,
}: SaveListSessionProviderProps) => {
  const session = useMemo(
    () => ({
      actions,
      isLoading,
      shouldShowRowPosters,
    }),
    [actions, isLoading, shouldShowRowPosters]
  )

  return (
    <SaveListSessionContext.Provider value={session}>
      {children}
      <LinkDialogs />
    </SaveListSessionContext.Provider>
  )
}

export const useSaveListSession = (): SaveListSession => {
  const session = useContext(SaveListSessionContext)
  if (session === null) {
    throw new Error(
      "useSaveListSession must be used within a SaveListSessionProvider"
    )
  }
  return session
}
