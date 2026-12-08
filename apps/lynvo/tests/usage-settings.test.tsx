import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { UsageSettings } from "~/features/site/settings/usage-settings"
import { clearAsyncResourceCache } from "~/hooks/use-async-resource"

import { requestPathname } from "./support/request-pathname"
import { silenceConsoleErrorLogs } from "./support/silence-console-error-logs"

// Tests stub the same-origin fetch boundary.
const stubUsageFetch = (readLynvoUsage: () => Promise<Response> | Response) => {
  return vi.fn(async (request: RequestInfo | URL) => {
    const pathname = requestPathname(request)
    if (pathname === "/api/data/usage") {
      return await readLynvoUsage()
    }
    if (pathname === "/api/plugin-servers/usage") {
      return Response.json([])
    }
    throw new Error(`Unexpected request in test: ${pathname}`)
  })
}

const expandBuiltInUsage = async () =>
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Expand Lynvo Plugin Server usage",
    })
  )

describe("UsageSettings", () => {
  beforeEach(() => {
    clearAsyncResourceCache()
    silenceConsoleErrorLogs()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("renders an error with retry instead of the loading skeleton when usage fails to load", async () => {
    vi.stubGlobal(
      "fetch",
      stubUsageFetch(async () => {
        throw new Error("network down")
      })
    )

    render(<UsageSettings lynvoPlugins={[]} userId="user-1" />)

    expect(
      await screen.findByRole("button", { name: "Try again" })
    ).toBeVisible()
    expect(screen.getByRole("alert")).toBeVisible()
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument()
    expect(screen.queryByText("Monthly usage limit")).not.toBeInTheDocument()
  })

  it("keeps cached usage visible and surfaces the error when a refresh fails", async () => {
    let usageRequestCount = 0
    vi.stubGlobal(
      "fetch",
      stubUsageFetch(() => {
        usageRequestCount += 1
        if (usageRequestCount === 1) {
          return Response.json({ metrics: [] })
        }
        throw new Error("network down")
      })
    )

    const { unmount } = render(
      <UsageSettings lynvoPlugins={[]} userId="user-1" />
    )
    await expandBuiltInUsage()
    expect(await screen.findByText("Monthly usage limit")).toBeVisible()
    unmount()

    // Age the cache entry past the TTL so the next mount revalidates.
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000)

    render(<UsageSettings lynvoPlugins={[]} userId="user-1" />)

    await expandBuiltInUsage()
    expect(screen.getByText("Monthly usage limit")).toBeVisible()
    expect(
      screen.queryByRole("status", { name: "Loading usage" })
    ).not.toBeInTheDocument()
    expect(
      await screen.findByRole("button", { name: "Try again" })
    ).toBeVisible()
    expect(screen.getByRole("alert")).toBeVisible()
  })

  it("loads usage after a successful retry", async () => {
    let usageRequestCount = 0
    vi.stubGlobal(
      "fetch",
      stubUsageFetch(() => {
        usageRequestCount += 1
        if (usageRequestCount === 1) {
          throw new Error("network down")
        }
        return Response.json({ metrics: [] })
      })
    )

    render(<UsageSettings lynvoPlugins={[]} userId="user-1" />)

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }))

    await expandBuiltInUsage()
    expect(await screen.findByText("Monthly usage limit")).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Try again" })
    ).not.toBeInTheDocument()
  })

  it("hides the usage panel until it is expanded and hides it again on collapse", async () => {
    vi.stubGlobal(
      "fetch",
      stubUsageFetch(() => Response.json({ metrics: [] }))
    )
    render(<UsageSettings lynvoPlugins={[]} />)

    const expandButton = await screen.findByRole("button", {
      name: "Expand Lynvo Plugin Server usage",
    })
    const panel = document.getElementById(
      expandButton.getAttribute("aria-controls") ?? ""
    )
    expect(panel).not.toBeVisible()

    fireEvent.click(expandButton)
    expect(panel).toBeVisible()

    fireEvent.click(
      screen.getByRole("button", { name: "Collapse Lynvo Plugin Server usage" })
    )
    expect(panel).not.toBeVisible()
  })

  it("uses the loaded plugin catalog for Lynvo usage names and icons", async () => {
    vi.stubGlobal(
      "fetch",
      stubUsageFetch(() =>
        Response.json({
          metrics: [
            {
              id: "drive-daily",
              label: "Drive extractions",
              used: 2,
              limit: 15,
              unit: "extractions",
              period: "daily",
              resetsAt: "2030-02-02T00:00:00.000Z",
              pluginId: "drive",
            },
          ],
        })
      )
    )

    const { container } = render(
      <UsageSettings
        lynvoPlugins={[
          {
            id: "drive",
            name: "Google Drive Index",
            sourceUrl: "https://drive.example",
            icon: { url: "https://drive.example/icon.png" },
            description: "Drive links",
            supportsDomains: false,
            domainRequired: "",
          },
        ]}
      />
    )

    await expandBuiltInUsage()
    expect(await screen.findByText("Google Drive Index")).toBeVisible()
    expect(
      screen.getByRole("img", { name: "Lynvo Plugin Server" })
    ).toBeVisible()
    expect(
      container.querySelector('img[src="https://drive.example/icon.png"]')
    ).toBeInTheDocument()
  })

  it("keeps raw metric labels available when the plugin catalog fails", async () => {
    vi.stubGlobal(
      "fetch",
      stubUsageFetch(() =>
        Response.json({
          metrics: [
            {
              id: "drive-daily",
              label: "Drive extractions",
              used: 2,
              limit: 15,
              unit: "extractions",
              period: "daily",
              resetsAt: "2030-02-02T00:00:00.000Z",
              pluginId: "drive",
            },
          ],
        })
      )
    )

    render(<UsageSettings lynvoPlugins={null} />)

    await expandBuiltInUsage()
    expect(await screen.findByText("Drive")).toBeVisible()
    expect(
      screen.getByText(
        "Lynvo Plugin Server details couldn’t be loaded. Plugin names and icons may be unavailable."
      )
    ).toBeVisible()
  })
})
