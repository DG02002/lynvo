import { render as testingRender } from "@testing-library/react"
import type { RenderResult } from "@testing-library/react"
import { createContext, useMemo, useContext } from "react"
import type { PropsWithChildren, ReactElement, ReactNode } from "react"
import { createMemoryRouter, RouterProvider } from "react-router"

const RenderedContentContext = createContext<ReactNode>(null)

const RenderedContent = () => useContext(RenderedContentContext)

export const renderWithMemoryRouter = (
  ui: ReactElement,
  initialEntries: string | Array<string> = "/save"
): RenderResult => {
  const initialEntryList = Array.isArray(initialEntries)
    ? initialEntries
    : [initialEntries]
  const RouterWrapper = ({ children }: PropsWithChildren) => {
    const router = useMemo(
      () =>
        createMemoryRouter([{ path: "*", element: <RenderedContent /> }], {
          initialEntries: initialEntryList,
        }),
      []
    )
    return (
      <RenderedContentContext.Provider value={children}>
        <RouterProvider router={router} />
      </RenderedContentContext.Provider>
    )
  }
  return testingRender(ui, { wrapper: RouterWrapper })
}
