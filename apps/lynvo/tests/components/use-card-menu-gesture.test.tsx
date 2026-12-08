import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useCardMenu } from "~/hooks/use-card-menu-gesture"
import { CARD_MENU_LONG_PRESS_DURATION_MS } from "~/lib/constants"

const originalPointerCapture = {
  getBoundingClientRect: Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "getBoundingClientRect"
  ),
  hasPointerCapture: Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "hasPointerCapture"
  ),
  releasePointerCapture: Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "releasePointerCapture"
  ),
  setPointerCapture: Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "setPointerCapture"
  ),
}

const CardMenuProbe = ({ onCardClick }: { onCardClick: () => void }) => {
  const {
    anchorBoxRef,
    consumeLongPress,
    isMenuOpen,
    menuGestureHandlers,
    pointerAnchor,
    setMenuOpen,
  } = useCardMenu(true)

  return (
    <div
      ref={anchorBoxRef}
      data-testid="anchor-box"
      data-pointer-left={pointerAnchor?.left ?? "none"}
      data-pointer-top={pointerAnchor?.top ?? "none"}
    >
      <button
        type="button"
        {...menuGestureHandlers}
        onClick={() => {
          if (!consumeLongPress()) {
            onCardClick()
          }
        }}
      >
        Card
      </button>
      <output data-testid="menu-state">{isMenuOpen ? "open" : "closed"}</output>
      <button type="button" onClick={() => setMenuOpen(false)}>
        Close menu
      </button>
    </div>
  )
}

afterEach(() => {
  vi.useRealTimers()
  for (const [name, descriptor] of Object.entries(originalPointerCapture)) {
    if (descriptor) {
      Object.defineProperty(HTMLElement.prototype, name, descriptor)
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, name)
    }
  }
})

describe("useCardMenu", () => {
  it("consumes the synthetic click after a long press and resets for later input", async () => {
    vi.useFakeTimers()
    Object.defineProperties(HTMLElement.prototype, {
      hasPointerCapture: { configurable: true, value: () => false },
      releasePointerCapture: { configurable: true, value: vi.fn() },
      setPointerCapture: { configurable: true, value: vi.fn() },
    })
    const onCardClick = vi.fn()
    render(<CardMenuProbe onCardClick={onCardClick} />)
    const card = screen.getByRole("button", { name: "Card" })

    fireEvent.pointerDown(card, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 20,
      clientY: 30,
    })
    await act(async () => {
      vi.advanceTimersByTime(CARD_MENU_LONG_PRESS_DURATION_MS)
    })
    fireEvent.pointerUp(card, { pointerId: 1, pointerType: "touch" })
    fireEvent.click(card)
    expect(onCardClick).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(100)
    })
    fireEvent.click(card)
    expect(onCardClick).toHaveBeenCalledOnce()
    fireEvent.contextMenu(card, { clientX: 80, clientY: 90 })
    expect(screen.getByTestId("menu-state")).toHaveTextContent("open")
  })

  it("clears pointer anchoring after a right-click menu closes", () => {
    Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(10, 20, 100, 100),
    })
    render(<CardMenuProbe onCardClick={vi.fn()} />)

    fireEvent.contextMenu(screen.getByRole("button", { name: "Card" }), {
      clientX: 40,
      clientY: 60,
    })
    expect(screen.getByTestId("anchor-box")).toHaveAttribute(
      "data-pointer-left",
      "30"
    )
    expect(screen.getByTestId("anchor-box")).toHaveAttribute(
      "data-pointer-top",
      "40"
    )

    fireEvent.click(screen.getByRole("button", { name: "Close menu" }))
    expect(screen.getByTestId("anchor-box")).toHaveAttribute(
      "data-pointer-left",
      "none"
    )
  })

  it("keeps keyboard context-menu events anchored to the trigger", () => {
    render(<CardMenuProbe onCardClick={vi.fn()} />)

    fireEvent.contextMenu(screen.getByRole("button", { name: "Card" }), {
      clientX: 0,
      clientY: 0,
    })

    expect(screen.getByTestId("menu-state")).toHaveTextContent("open")
    expect(screen.getByTestId("anchor-box")).toHaveAttribute(
      "data-pointer-left",
      "none"
    )
  })
})
