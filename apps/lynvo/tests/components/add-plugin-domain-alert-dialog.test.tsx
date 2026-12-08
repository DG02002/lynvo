import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { AddPluginDomainAlertDialog } from "~/components/links/add-plugin-domain-alert-dialog"

describe("AddPluginDomainAlertDialog", () => {
  it("offers Add domain and Not now without revealing the password", () => {
    const onAdd = vi.fn()
    const onDismiss = vi.fn()

    render(
      <AddPluginDomainAlertDialog
        suggestion={{
          domain: "index.example.com",
          pluginId: "example-drive-index",
          pluginName: "Example Drive Index",
          sanitizedUrl: "https://index.example.com/0:/Movies/",
          username: "source-user",
          password: "source-secret",
          pluginServerId: "lynvo-plugin-server",
        }}
        isAdding={false}
        onAdd={onAdd}
        onDismiss={onDismiss}
      />
    )

    expect(
      screen.getByRole("heading", {
        name: "Add this domain for faster loading?",
      })
    ).toBeInTheDocument()
    expect(screen.getByText("index.example.com")).toBeInTheDocument()
    expect(
      screen.getByText(/Lynvo recognized.*Example Drive Index/)
    ).toBeInTheDocument()
    expect(screen.queryByText("source-secret")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Add domain" }))
    expect(onAdd).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(onDismiss).toHaveBeenCalledOnce()
  })
})

describe("AddPluginDomainAlertDialog credential prompt", () => {
  const credentialSuggestion = {
    domain: "index.example.com",
    pluginId: "example-drive-index",
    pluginName: "Example Drive Index",
    sanitizedUrl: "https://index.example.com/fallback?id=folder",
    pluginServerId: "lynvo-plugin-server",
    requiredCredentialKind: "http-basic" as const,
    retryUrl: "https://index.example.com/fallback?id=folder",
  }

  it("asks for a username and password before adding the domain", () => {
    const onAdd = vi.fn()

    render(
      <AddPluginDomainAlertDialog
        suggestion={credentialSuggestion}
        isAdding={false}
        onAdd={onAdd}
        onDismiss={vi.fn()}
      />
    )

    expect(
      screen.getByRole("heading", { name: "Sign in to load this link?" })
    ).toBeInTheDocument()
    const addButton = screen.getByRole("button", { name: "Add and load" })
    expect(addButton).toBeDisabled()

    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: " source-user " },
    })
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "source-secret" },
    })
    fireEvent.click(addButton)

    expect(onAdd).toHaveBeenCalledWith({
      username: "source-user",
      password: "source-secret",
    })
  })

  it("asks only for a password when the Plugin uses a domain password", () => {
    const onAdd = vi.fn()

    render(
      <AddPluginDomainAlertDialog
        suggestion={{
          ...credentialSuggestion,
          requiredCredentialKind: "domain-password",
        }}
        isAdding={false}
        onAdd={onAdd}
        onDismiss={vi.fn()}
      />
    )

    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "source-secret" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Add and load" }))

    expect(onAdd).toHaveBeenCalledWith({
      username: undefined,
      password: "source-secret",
    })
  })

  it("keeps Not now enabled while the credential fields are empty", () => {
    const onDismiss = vi.fn()

    render(
      <AddPluginDomainAlertDialog
        suggestion={{
          ...credentialSuggestion,
          requiredCredentialKind: "domain-password",
        }}
        isAdding={false}
        onAdd={vi.fn()}
        onDismiss={onDismiss}
      />
    )

    expect(screen.getByRole("button", { name: "Add and load" })).toBeDisabled()
    const cancelButton = screen.getByRole("button", { name: "Not now" })
    expect(cancelButton).toBeEnabled()
    fireEvent.click(cancelButton)
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it("links the confirm action to the credential form submit", () => {
    const onAdd = vi.fn()
    const onDismiss = vi.fn()
    const props = {
      suggestion: {
        ...credentialSuggestion,
        requiredCredentialKind: "domain-password" as const,
      },
      isAdding: false,
      onAdd,
      onDismiss,
    }

    const { rerender } = render(<AddPluginDomainAlertDialog {...props} />)

    const passwordField = screen.getByLabelText("Password")
    const form = passwordField.closest("form")
    const addButton = screen.getByRole("button", { name: "Add and load" })
    expect(form).toHaveAttribute("id", "plugin-domain-credentials-form")
    expect(addButton).toHaveAttribute("type", "submit")
    expect(addButton).toHaveAttribute("form", "plugin-domain-credentials-form")

    fireEvent.submit(form!)
    expect(onAdd).not.toHaveBeenCalled()

    fireEvent.change(passwordField, { target: { value: "source-secret" } })
    fireEvent.submit(form!)
    expect(onAdd).toHaveBeenCalledWith({
      username: undefined,
      password: "source-secret",
    })

    rerender(<AddPluginDomainAlertDialog {...props} isAdding />)
    expect(passwordField).toHaveValue("source-secret")
    expect(addButton).toBeDisabled()
  })

  it("clears credentials when a different suggestion replaces the prompt", () => {
    const onAdd = vi.fn()
    const props = {
      suggestion: {
        ...credentialSuggestion,
        requiredCredentialKind: "domain-password" as const,
      },
      isAdding: false,
      onAdd,
      onDismiss: vi.fn(),
    }
    const { rerender } = render(<AddPluginDomainAlertDialog {...props} />)

    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "first-domain-secret" },
    })
    rerender(
      <AddPluginDomainAlertDialog
        {...props}
        suggestion={{
          ...props.suggestion,
          domain: "another.example.com",
          sanitizedUrl: "https://another.example.com/folder",
        }}
      />
    )

    expect(screen.getByLabelText("Password")).toHaveValue("")
  })

  it("names the Custom Plugin Server that will get the domain", () => {
    render(
      <AddPluginDomainAlertDialog
        suggestion={{
          ...credentialSuggestion,
          pluginServerName: "Media Index",
        }}
        isAdding={false}
        onAdd={vi.fn()}
        onDismiss={vi.fn()}
      />
    )

    expect(
      screen
        .getByText(/Example Drive Index on/)
        .querySelector("strong:last-of-type")
    ).toHaveTextContent("Media Index")
  })
})
