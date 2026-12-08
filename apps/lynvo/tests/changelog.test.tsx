import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router"
import { describe, expect, it } from "vitest"

import Changelog from "~/features/site/routes/_site.changelog"

const CurrentLocation = () => {
  const location = useLocation()
  return <output aria-label="Current location">{location.search}</output>
}

const PRODUCT_POST_TITLE = "Gallery, guides, and more reliable link management"
const PRODUCT_ENTRY_TITLE = "Gallery now shows the full Library at a glance"
const PLUGIN_SERVER_POST_TITLE =
  "Manage Plugin Domains, proxy access, and usage"
const PLUGIN_SERVER_ENTRY_TITLE = "Add a recognized Plugin Domain while saving"
const OLDEST_PLUGIN_SERVER_POST_TITLE = "Save from Bhadoo and OneDrive indexes"

const renderChangelog = (path: string) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Changelog />
      <CurrentLocation />
    </MemoryRouter>
  )
  return screen.getByRole("region", { name: "Changelog updates" })
}

const getPostTitles = (updates: HTMLElement) =>
  within(updates)
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent)

describe("Changelog", () => {
  it("reads the selected category from the URL", () => {
    const updates = renderChangelog("/changelog?type=plugin-server")

    expect(screen.getByRole("tab", { name: "Plugin Server" })).toHaveAttribute(
      "aria-selected",
      "true"
    )
    expect(getPostTitles(updates)).toContain(PLUGIN_SERVER_POST_TITLE)
    expect(getPostTitles(updates)).not.toContain(PRODUCT_POST_TITLE)
    expect(
      within(updates).getByRole("heading", { name: PLUGIN_SERVER_ENTRY_TITLE })
    ).toBeVisible()
  })

  it("updates the URL and visible posts when a tab is selected", () => {
    const updates = renderChangelog("/changelog")

    fireEvent.click(screen.getByRole("tab", { name: "Product" }))
    expect(screen.getByLabelText("Current location")).toHaveTextContent(
      "?type=general"
    )
    expect(getPostTitles(updates)).toContain(PRODUCT_POST_TITLE)
    expect(getPostTitles(updates)).not.toContain(PLUGIN_SERVER_POST_TITLE)

    fireEvent.click(screen.getByRole("tab", { name: "Plugin Server" }))
    expect(screen.getByLabelText("Current location")).toHaveTextContent(
      "?type=plugin-server"
    )
    expect(getPostTitles(updates)).toContain(PLUGIN_SERVER_POST_TITLE)
    expect(getPostTitles(updates)).not.toContain(PRODUCT_POST_TITLE)

    fireEvent.click(screen.getByRole("tab", { name: "All" }))
    expect(screen.getByLabelText("Current location")).toBeEmptyDOMElement()
  })

  it("lists every post from the category tabs as a summary on All", () => {
    const updates = renderChangelog("/changelog")

    expect(getPostTitles(updates)).toEqual([
      PRODUCT_POST_TITLE,
      PLUGIN_SERVER_POST_TITLE,
      "Choose how to browse your Library",
      "See usage for Lynvo and Custom Plugin Servers",
      "Save a link and open it on an Android player",
    ])
    expect(
      within(updates).getByRole("link", { name: PLUGIN_SERVER_POST_TITLE })
    ).toHaveAttribute("href", "/changelog/2026-12-08?type=plugin-server")
    expect(
      within(updates).queryByRole("heading", { name: PRODUCT_ENTRY_TITLE })
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Load more" }))
    expect(getPostTitles(updates).at(-1)).toBe(OLDEST_PLUGIN_SERVER_POST_TITLE)
    expect(
      screen.queryByRole("button", { name: "Load more" })
    ).not.toBeInTheDocument()
  })
})
