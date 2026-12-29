import { act, useRef } from "react"
import { createRoot } from "react-dom/client"
import { it, expect, vi, afterEach } from "vitest"

import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { joinNavKey, MOUNT_CHUNK_EVENT } from "~/lib/navigation-keys"
import { findNextIndex } from "~/lib/spatial-focus"
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
  delete document.documentElement.dataset.lynvoReducedEffects
})
it("prefers a shared column before falling back", () => {
  const current = { top: 0, left: 0, right: 30, bottom: 30 }
  const side = { top: 31, left: 40, right: 70, bottom: 61 }
  const below = { ...current, top: 40, bottom: 70 }
  expect(findNextIndex([side, below], current, "down")).toBe(1)
  expect(findNextIndex([side], current, "down")).toBe(0)
})
const List = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "test" })
  return (
    <div ref={containerRef} data-nav-region="list">
      {Array.from({ length: 300 }, (_, index) => (
        <button type="button" key={index} data-nav-key={index}>
          {index}
        </button>
      ))}
    </div>
  )
}
it("moves by index and jumps five rows without measuring every button", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const container = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", container)
  const root = createRoot(container)
  await act(async () => root.render(<List />))
  const buttons = container.querySelectorAll("button")
  buttons[0].focus()
  const reads = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect")
  buttons[0].dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  )
  expect(document.activeElement).toBe(buttons[1])
  expect(reads.mock.calls.length).toBeLessThanOrEqual(2)
  buttons[1].dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageDown", bubbles: true })
  )
  expect(document.activeElement).toBe(buttons[6])
  await act(async () => root.unmount())
  container.remove()
})

const Region = ({ view }: { view: string }) => {
  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: view })
  return <div ref={containerRef} />
}
const setup = async (view: string) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const host = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", host)
  const root = createRoot(host)
  await act(async () => root.render(<Region view={view} />))
  const container = host.querySelector("div")!
  const add = (
    parent: HTMLElement,
    tag: string,
    attributes: Record<string, string> = {}
  ) => {
    const element = document.createElement(tag)
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, value)
    }
    parent.insertAdjacentElement("beforeend", element)
    return element
  }
  const box = (element: HTMLElement, x: number, y: number) => {
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(
      new DOMRect(x, y, 30, 30)
    )
    return element
  }
  const cleanup = async () => {
    await act(async () => root.unmount())
    host.remove()
  }
  return { container, add, box, cleanup }
}
const press = (key: string, expected: HTMLElement) => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  })
  document.activeElement?.dispatchEvent(event)
  expect(document.activeElement).toBe(expected)
  expect(event.defaultPrevented).toBe(true)
}
it("skips disabled settings controls and exits radios vertically", async ({
  onTestFinished,
}) => {
  const { container, add, box, cleanup } = await setup("controls")
  onTestFinished(cleanup)
  const panel = add(container, "div", { "data-nav-region": "list" })
  const control = (role: string, y: number) =>
    box(add(panel, "span", { role, tabindex: "0" }), 0, y)
  const toggle = control("switch", 0)
  control("checkbox", 40).setAttribute("data-disabled", "")
  control("checkbox", 80).tabIndex = -1
  const check = control("checkbox", 120)
  const action = control("button", 160)
  const label = box(add(panel, "label"), 0, 200)
  const radio = add(label, "input", { type: "radio", class: "sr-only" })
  const last = box(add(panel, "button"), 0, 240)
  toggle.focus()
  press("ArrowDown", check)
  press("ArrowDown", action)
  press("ArrowDown", radio)
  press("ArrowUp", action)
  radio.focus()
  press("ArrowDown", last)
})
it("moves within rows before crossing regions and restores the remembered parent", async ({
  onTestFinished,
}) => {
  const { container, add, box, cleanup } = await setup("folder")
  onTestFinished(cleanup)
  const header = add(container, "header")
  const back = box(add(header, "button", { "data-nav-back": "" }), 0, 0)
  const headerMenu = box(add(header, "button"), 160, 0)
  box(add(container, "button", { "data-nav-skip": "" }), 0, 100)
  const list = add(container, "div", { "data-nav-region": "list" })
  const chunk = add(list, "div", { "data-nav-chunk": "" })
  const row = (key: string, y: number) =>
    box(add(chunk, "button", { "data-nav-key": key }), 100, y)
  row("previous", 50)
  const parent = row("episode", 100)
  const menu = box(add(chunk, "button"), 160, 100)
  const child = row(joinNavKey("episode", "server"), 150)
  await act(async () => undefined)
  parent.focus()
  press("ArrowRight", menu)
  press("ArrowLeft", parent)
  press("ArrowDown", child)
  press("ArrowUp", parent)
  press("ArrowLeft", back)
  press("ArrowRight", headerMenu)
  child.focus()
  child.remove()
  headerMenu.remove()
  back.focus()
  press("ArrowRight", parent)
  const sidebar = add(container, "div", { "data-nav-region": "sidebar" })
  const active = box(add(sidebar, "button", { "aria-current": "page" }), 0, 40)
  vi.spyOn(sidebar, "getClientRects").mockReturnValue(
    Object.assign([new DOMRect(0, 0, 30, 200)], { item: () => null })
  )
  press("ArrowLeft", active)
  press("ArrowLeft", back)
  active.focus()
  press("ArrowRight", parent)
})
it("wakes the next date section and skips disabled rows", async ({
  onTestFinished,
}) => {
  const { container, add, cleanup } = await setup("date-groups")
  onTestFinished(cleanup)
  const first = add(add(container, "section"), "div", { "data-nav-chunk": "" })
  const start = add(first, "button", { "data-nav-key": "one" })
  const disabled = add(first, "button", { "data-nav-key": "two", disabled: "" })
  add(first, "button", { "data-nav-key": "three", "aria-disabled": "true" })
  const last = add(add(container, "section"), "div", {
    "data-nav-chunk": "",
    "aria-hidden": "true",
  })
  const end = document.createElement("button")
  end.dataset.navKey = "four"
  last.addEventListener(MOUNT_CHUNK_EVENT, () => {
    last.removeAttribute("aria-hidden")
    last.insertAdjacentElement("beforeend", end)
  })
  await act(async () => undefined)
  start.focus()
  press("ArrowDown", end)
  disabled.removeAttribute("disabled")
  await act(async () => undefined)
  press("ArrowUp", disabled)
})

it("moves down from a keyed approval button outside a list", async ({
  onTestFinished,
}) => {
  const { container, add, box, cleanup } = await setup("approval")
  onTestFinished(cleanup)
  const approve = box(
    add(container, "button", { "data-nav-key": "approve" }),
    0,
    0
  )
  const policy = box(add(container, "a", { href: "/privacy" }), 0, 60)
  approve.focus()
  press("ArrowDown", policy)
})
