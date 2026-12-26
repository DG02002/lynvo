import { render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SecuritySettings } from "~/features/site/settings/security-settings"

describe("Security settings browser data", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("loads active sessions through a same-origin Lynvo operation", async () => {
    const requestedPaths: Array<string> = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(
          typeof input !== "string" && "url" in input
            ? input.url
            : String(input),
          "https://lynvo.test"
        )
        requestedPaths.push(url.pathname)
        if (url.pathname === "/api/settings/security/sessions") {
          return Response.json([
            {
              id: "session-1",
              deviceName: "Test MacBook",
              lastActiveAt: 1_700_000_000_000,
              createdAt: 1_699_000_000_000,
              isCurrent: true,
            },
          ])
        }
        return new Response(null, { status: 404 })
      })
    )

    render(
      <SecuritySettings
        user={{ id: "user-1", email: "user@example.com", sid: "session-1" }}
        showActiveSessions
        onShowActiveSessionsChange={vi.fn()}
      />
    )

    expect(await screen.findByText("Test MacBook")).toBeVisible()
    expect(requestedPaths).toContain("/api/settings/security/sessions")
  })
})
