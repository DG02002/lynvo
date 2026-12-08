import { useState } from "react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { Field, FieldGroup } from "~/components/field"
import { FormDialogInput } from "~/components/form-dialog-input"
import { PluginIcon } from "~/components/plugin-icon"
import type { PluginDomainSuggestion } from "~/lib/plugin-domain"

export interface PluginDomainCredentials {
  username?: string
  password: string
}

interface AddPluginDomainAlertDialogProps {
  suggestion: PluginDomainSuggestion | null
  isAdding: boolean
  onAdd: (credentials?: PluginDomainCredentials) => void
  onDismiss: () => void
}

const EMPTY_CREDENTIALS = { username: "", password: "" }
const CLOSED_SUGGESTION_KEY = "closed"

interface CredentialState {
  readonly suggestionKey: string
  readonly credentials: typeof EMPTY_CREDENTIALS
}

const AddPluginDomainAlertDialogContent = ({
  suggestion,
  isAdding,
  onAdd,
  onDismiss,
}: AddPluginDomainAlertDialogProps) => {
  const suggestionKey = suggestion
    ? `${suggestion.pluginServerId}:${suggestion.pluginId}:${suggestion.domain}:${suggestion.requiredCredentialKind ?? ""}`
    : CLOSED_SUGGESTION_KEY
  const [credentialState, setCredentialState] = useState<CredentialState>({
    suggestionKey: CLOSED_SUGGESTION_KEY,
    credentials: EMPTY_CREDENTIALS,
  })
  const credentials =
    credentialState.suggestionKey === suggestionKey
      ? credentialState.credentials
      : EMPTY_CREDENTIALS
  const updateCredentials = (
    update: (current: typeof EMPTY_CREDENTIALS) => typeof EMPTY_CREDENTIALS
  ) => {
    setCredentialState((currentState) => ({
      suggestionKey,
      credentials: update(
        currentState.suggestionKey === suggestionKey
          ? currentState.credentials
          : EMPTY_CREDENTIALS
      ),
    }))
  }
  const credentialKind = suggestion?.requiredCredentialKind
  const needsUsername = credentialKind === "http-basic"
  const pluginServerName = suggestion?.pluginServerName
  const recognizedPlugin = (
    <>
      {suggestion?.pluginName}
      {pluginServerName && (
        <>
          {" "}
          on <strong>{pluginServerName}</strong>
        </>
      )}
    </>
  )
  const hasCredentials =
    credentials.password !== "" &&
    (!needsUsername || credentials.username.trim() !== "")

  const handleAdd = () => {
    if (!credentialKind) {
      onAdd()
      return
    }
    onAdd({
      username: needsUsername ? credentials.username.trim() : undefined,
      password: credentials.password,
    })
  }

  return (
    <ConfirmationAlertDialog
      open={Boolean(suggestion)}
      onOpenChange={(open) => {
        if (!open && !isAdding) {
          setCredentialState({
            suggestionKey: CLOSED_SUGGESTION_KEY,
            credentials: EMPTY_CREDENTIALS,
          })
          onDismiss()
        }
      }}
      title={
        credentialKind
          ? "Sign in to load this link?"
          : "Add this domain for faster loading?"
      }
      media={
        <PluginIcon
          iconUrl={suggestion?.pluginIconUrl}
          className="mx-auto size-16"
        />
      }
      description={
        credentialKind ? (
          <>
            Enter the {needsUsername ? "username and password" : "password"} for{" "}
            <strong>{suggestion?.domain}</strong> ({recognizedPlugin}) to load
            this link.
          </>
        ) : (
          <>
            Lynvo recognized <strong>{suggestion?.domain}</strong> as{" "}
            {recognizedPlugin}. A Plugin Domain is the site address this Plugin
            handles. Add it so Lynvo can use this Plugin for the site next time.
          </>
        )
      }
      confirmLabel={credentialKind ? "Add and load" : "Add domain"}
      confirmForm={
        credentialKind ? "plugin-domain-credentials-form" : undefined
      }
      cancelLabel="Not now"
      disabled={Boolean(credentialKind) && !hasCredentials}
      pending={isAdding}
      onConfirm={handleAdd}
    >
      {credentialKind && (
        <form
          key={suggestionKey}
          id="plugin-domain-credentials-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (hasCredentials && !isAdding) {
              handleAdd()
            }
          }}
        >
          <FieldGroup className="mt-4 gap-4">
            {needsUsername && (
              <Field className="gap-1.5">
                <FormDialogInput
                  id="plugin-domain-suggestion-username"
                  label="Username"
                  value={credentials.username}
                  onChange={(event) =>
                    updateCredentials((current) => ({
                      ...current,
                      username: event.target.value,
                    }))
                  }
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                />
              </Field>
            )}
            <Field className="gap-1.5">
              <FormDialogInput
                id="plugin-domain-suggestion-password"
                label="Password"
                type="password"
                value={credentials.password}
                onChange={(event) =>
                  updateCredentials((current) => ({
                    ...current,
                    password: event.target.value,
                  }))
                }
                autoComplete="current-password"
                required
              />
            </Field>
          </FieldGroup>
        </form>
      )}
    </ConfirmationAlertDialog>
  )
}

export function AddPluginDomainAlertDialog(
  props: AddPluginDomainAlertDialogProps
) {
  return <AddPluginDomainAlertDialogContent {...props} />
}
