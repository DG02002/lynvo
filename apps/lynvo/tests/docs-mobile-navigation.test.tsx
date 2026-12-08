import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { createMemoryRouter, RouterProvider } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { DocsMobileNavigation } from "../app/components/header/docs-mobile-navigation"

const page = (slug: string, navLabel: string) => ({
  slug,
  navLabel,
  url: `/docs/${slug}`,
  preloadContent: () => undefined,
})

const groups = [
  {
    group: "Get started",
    pages: [page("sign-in", "Sign in"), page("general", "General")],
  },
]

const renderDocsMobileNavigation = (initialEntry: string) => {
  const router = createMemoryRouter(
    [
      {
        id: "root",
        path: "*",
        loader: () => ({ user: null }),
        element: <DocsMobileNavigation sectionKey="user" groups={groups} />,
      },
    ],
    { initialEntries: [initialEntry] }
  )

  render(<RouterProvider router={router} />)

  return router
}

const openNavigation = async () => {
  fireEvent.click(
    await screen.findByRole("button", { name: "Open navigation" })
  )
  return screen.findByRole("dialog", { name: "Documentation menu" })
}

describe("docs mobile navigation", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      media: "",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("opens a full-screen panel listing the current section with the current page marked", async () => {
    renderDocsMobileNavigation("/docs/sign-in")

    const dialog = await openNavigation()
    const pageNavigation = within(dialog).getByRole("navigation", {
      name: "Documentation navigation",
    })
    const currentPageLink = within(pageNavigation).getByRole("link", {
      current: "page",
    })

    expect(currentPageLink).toHaveAttribute("href", "/docs/sign-in")
  })

  it("offers the section switcher in the panel", async () => {
    renderDocsMobileNavigation("/docs/sign-in")

    const dialog = await openNavigation()
    const switcher = within(dialog).getByRole("button", { name: /Docs/ })

    expect(switcher).toHaveAttribute("aria-haspopup", "menu")
    fireEvent.click(switcher)
    expect(
      within(dialog).getByRole("menuitemradio", { name: "Developer" })
    ).toHaveAttribute("aria-checked", "false")
  })

  it("keeps Escape in the section switcher from reaching document listeners", async () => {
    renderDocsMobileNavigation("/docs/sign-in")

    const dialog = await openNavigation()
    fireEvent.click(within(dialog).getByRole("button", { name: /Docs/ }))
    const currentSectionItem = within(dialog).getByRole("menuitemradio", {
      name: "Docs",
    })
    const escapeEvent = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
    })
    const stopImmediatePropagation = vi.spyOn(
      escapeEvent,
      "stopImmediatePropagation"
    )

    fireEvent(currentSectionItem, escapeEvent)

    expect(stopImmediatePropagation).toHaveBeenCalledOnce()
    expect(
      screen.getByRole("dialog", { name: "Documentation menu" })
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole("menuitemradio", { name: "Docs" })
    ).not.toBeInTheDocument()
  })

  it("closes from the close button and on Escape", async () => {
    renderDocsMobileNavigation("/docs/sign-in")

    await openNavigation()
    fireEvent.click(screen.getByRole("button", { name: "Close navigation" }))
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Documentation menu" })
      ).not.toBeInTheDocument()
    )

    await openNavigation()
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    })
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Documentation menu" })
      ).not.toBeInTheDocument()
    )
  })

  it("closes when the route changes", async () => {
    const router = renderDocsMobileNavigation("/docs/sign-in")

    await openNavigation()
    await act(() => router.navigate("/docs/general"))

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Documentation menu" })
      ).not.toBeInTheDocument()
    )
  })
})
