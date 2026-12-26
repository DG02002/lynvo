import { useEffect, useRef } from "react"

import { PLAYER_DEFINITIONS } from "~/lib/player-utils"
import type { CSSVariableStyle } from "~/lib/style"

import { useAnimationActivity } from "./use-animation-activity"

const PLAYER_PREVIEWS = {
  just: "/images/player-previews/just-player.webp",
  vlc: "/images/player-previews/vlc-player.webp",
  mpv: "/images/player-previews/mpv-player.webp",
  mx: "/images/player-previews/mx-player.webp",
} satisfies Record<(typeof PLAYER_DEFINITIONS)[number]["id"], string>

// The initial slot placement travels through custom properties so the
// .player-card-swap__card class owns the real declarations.
type PlayerCardSlotStyle = CSSVariableStyle<
  | "--card-transform"
  | "--card-opacity"
  | "--card-z-index"
  | "--card-depth-opacity"
>

const INITIAL_PLAYER_ORDER = PLAYER_DEFINITIONS.map((_, index) => index)

type Slot = {
  depth: number
  x: number
  y: number
  z: number
  zIndex: number
}

type CardLayout = {
  cardDistance: number
  verticalDistance: number
  skew: number
  dropDistance: number
}

const DEFAULT_LAYOUT: CardLayout = {
  cardDistance: 54,
  verticalDistance: 68,
  skew: 5,
  dropDistance: 500,
}

const getLayout = (viewportWidth: number): CardLayout => {
  if (viewportWidth <= 640) {
    return {
      cardDistance: 18,
      verticalDistance: 34,
      skew: 2.5,
      dropDistance: 340,
    }
  }

  if (viewportWidth <= 1024) {
    return {
      cardDistance: 36,
      verticalDistance: 50,
      skew: 4,
      dropDistance: 420,
    }
  }

  return DEFAULT_LAYOUT
}

const SWAP_DELAY = 4400

// Cards fly between slots while their DOM order stays fixed, so paint depth
// during the swap can only come from z-index.
const makeSlot = (index: number, layout: CardLayout): Slot => ({
  depth: index,
  x: index * layout.cardDistance,
  y: index * -layout.verticalDistance,
  z: index * layout.cardDistance * -1.5,
  zIndex: PLAYER_DEFINITIONS.length - index,
})

const transformForSlot = (slot: Slot, layout: CardLayout) =>
  `translate(-50%, -50%) translate3d(${slot.x}px, ${slot.y}px, ${slot.z}px) skewY(${layout.skew}deg)`

const transformForDrop = (slot: Slot, layout: CardLayout) =>
  `translate(-50%, -50%) translate3d(${slot.x}px, ${slot.y + layout.dropDistance}px, ${slot.z}px) skewY(${layout.skew}deg)`

const DEPTH_OPACITY = [1, 0.9, 0.78, 0.66] as const

const opacityForSlot = (slot: Slot) =>
  DEPTH_OPACITY[slot.depth] ?? DEPTH_OPACITY[3]

// Back cards fade in a blurred copy of their preview (.player-card-swap__depth).
// The blur is static CSS rendered once; animating CSS filter repaints every
// frame and stutters on mid-range Android TVs, so only this layer's opacity
// animates.
const DEPTH_BLUR_LAYER_OPACITY = [0, 0.35, 0.7, 1] as const

const depthOpacityForSlot = (slot: Slot) =>
  DEPTH_BLUR_LAYER_OPACITY[slot.depth] ?? DEPTH_BLUR_LAYER_OPACITY[3]

const depthLayerOf = (card: HTMLElement) =>
  card.querySelector<HTMLElement>(".player-card-swap__depth")

interface FrontCardDropAnimation {
  animations: Array<Animation>
  backSlot: Slot
}

const createFrontCardDropAnimation = (
  frontCard: HTMLElement,
  layout: CardLayout
): FrontCardDropAnimation => {
  const frontSlot = makeSlot(0, layout)
  const backSlot = makeSlot(PLAYER_DEFINITIONS.length - 1, layout)
  const timing: KeyframeAnimationOptions = { duration: 1900, fill: "forwards" }
  const animations = [
    frontCard.animate(
      [
        {
          transform: transformForSlot(frontSlot, layout),
          opacity: opacityForSlot(frontSlot),
          offset: 0,
        },
        {
          transform: transformForDrop(frontSlot, layout),
          opacity: opacityForSlot(frontSlot),
          offset: 0.3,
          easing: "cubic-bezier(0.4, 0, 0.6, 1)",
        },
        {
          transform: transformForSlot(backSlot, layout),
          opacity: opacityForSlot(backSlot),
          offset: 1,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        },
      ],
      timing
    ),
  ]

  const depthLayer = depthLayerOf(frontCard)
  if (depthLayer) {
    animations.push(
      depthLayer.animate(
        [
          { opacity: depthOpacityForSlot(frontSlot), offset: 0 },
          {
            opacity: depthOpacityForSlot(frontSlot),
            offset: 0.3,
            easing: "cubic-bezier(0.4, 0, 0.6, 1)",
          },
          {
            opacity: depthOpacityForSlot(backSlot),
            offset: 1,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          },
        ],
        timing
      )
    )
  }

  return { animations, backSlot }
}

const createCardPromotionAnimations = (
  cards: Array<HTMLElement | null>,
  cardOrder: ReadonlyArray<number>,
  layout: CardLayout
): Array<Animation> =>
  cardOrder.flatMap((cardIndex, index) => {
    const card = cards[cardIndex]
    if (!card) {
      return []
    }

    const fromSlot = makeSlot(index + 1, layout)
    const toSlot = makeSlot(index, layout)
    card.style.zIndex = String(toSlot.zIndex)
    const timing: KeyframeAnimationOptions = {
      delay: 160 + index * 100,
      duration: 1420,
      easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      fill: "forwards",
    }
    const animations = [
      card.animate(
        [
          {
            transform: transformForSlot(fromSlot, layout),
            opacity: opacityForSlot(fromSlot),
          },
          {
            transform: transformForSlot(toSlot, layout),
            opacity: opacityForSlot(toSlot),
          },
        ],
        timing
      ),
    ]

    const depthLayer = depthLayerOf(card)
    if (depthLayer) {
      animations.push(
        depthLayer.animate(
          [
            { opacity: depthOpacityForSlot(fromSlot) },
            { opacity: depthOpacityForSlot(toSlot) },
          ],
          timing
        )
      )
    }

    return animations
  })

export const PlayerCardSwap = () => {
  const { animationContainerRef, isAnimationActive } =
    useAnimationActivity<HTMLUListElement>()
  const cardRefs = useRef<Array<HTMLElement | null>>([])
  const orderRef = useRef(INITIAL_PLAYER_ORDER)
  const timerRef = useRef<number | undefined>(undefined)
  const runningRef = useRef(false)
  const pausedRef = useRef(false)
  const reducedMotionRef = useRef(false)
  const animationsRef = useRef<Array<Animation>>([])
  const scheduleRef = useRef<(delay?: number) => void>(() => {})
  const layoutRef = useRef(DEFAULT_LAYOUT)
  const zIndexTimerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!isAnimationActive) {
      return undefined
    }

    let disposed = false
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    reducedMotionRef.current = mediaQuery.matches
    layoutRef.current = getLayout(window.innerWidth)

    const placeCards = () => {
      orderRef.current.forEach((cardIndex, slotIndex) => {
        const card = cardRefs.current[cardIndex]
        if (!card) {
          return
        }

        const slot = makeSlot(slotIndex, layoutRef.current)
        card.style.transform = transformForSlot(slot, layoutRef.current)
        card.style.opacity = String(opacityForSlot(slot))
        card.style.zIndex = String(slot.zIndex)
        card.style.setProperty(
          "--card-depth-opacity",
          String(depthOpacityForSlot(slot))
        )
      })
    }

    const scheduleSwap = (delay = SWAP_DELAY) => {
      window.clearTimeout(timerRef.current)
      if (pausedRef.current || reducedMotionRef.current) {
        return
      }
      timerRef.current = window.setTimeout(() => void swap(), delay)
    }
    scheduleRef.current = scheduleSwap

    const completeSwap = (nextOrder: Array<number>, frontIndex: number) => {
      orderRef.current = [...nextOrder, frontIndex]
      animationsRef.current.forEach((animation) => animation.cancel())
      animationsRef.current = []
      placeCards()
      runningRef.current = false
      scheduleSwap()
    }

    const swap = async () => {
      if (runningRef.current || pausedRef.current || reducedMotionRef.current) {
        scheduleSwap()
        return
      }

      runningRef.current = true
      const layout = layoutRef.current
      const [frontIndex, ...remaining] = orderRef.current
      const frontCard = cardRefs.current[frontIndex]

      if (!frontCard) {
        runningRef.current = false
        return
      }

      const { animations: frontAnimations, backSlot } =
        createFrontCardDropAnimation(frontCard, layout)
      const promotionAnimations = createCardPromotionAnimations(
        cardRefs.current,
        remaining,
        layout
      )
      animationsRef.current = [...frontAnimations, ...promotionAnimations]

      zIndexTimerRef.current = window.setTimeout(() => {
        frontCard.style.zIndex = String(backSlot.zIndex)
      }, 570)

      await Promise.allSettled(
        animationsRef.current.map((animation) => animation.finished)
      )

      if (disposed) {
        return
      }

      completeSwap(remaining, frontIndex)
    }

    const updateMotionPreference = () => {
      reducedMotionRef.current = mediaQuery.matches
      if (mediaQuery.matches) {
        window.clearTimeout(timerRef.current)
      } else {
        scheduleSwap()
      }
    }

    const updateLayout = () => {
      layoutRef.current = getLayout(window.innerWidth)
      if (!runningRef.current) {
        placeCards()
      }
    }

    placeCards()
    scheduleSwap()
    mediaQuery.addEventListener("change", updateMotionPreference)
    window.addEventListener("resize", updateLayout)

    return () => {
      disposed = true
      window.clearTimeout(timerRef.current)
      window.clearTimeout(zIndexTimerRef.current)
      animationsRef.current.forEach((animation) => animation.cancel())
      animationsRef.current = []
      runningRef.current = false
      scheduleRef.current = () => {}
      mediaQuery.removeEventListener("change", updateMotionPreference)
      window.removeEventListener("resize", updateLayout)
    }
  }, [isAnimationActive])

  const pause = () => {
    pausedRef.current = true
    window.clearTimeout(timerRef.current)
  }

  const resume = () => {
    pausedRef.current = false
    scheduleRef.current()
  }

  return (
    <ul
      ref={animationContainerRef}
      className="player-card-swap"
      aria-label="Android player previews"
      onPointerEnter={pause}
      onPointerLeave={resume}
    >
      {PLAYER_DEFINITIONS.map((player, index) => {
        const preview = PLAYER_PREVIEWS[player.id]
        const initialSlot = makeSlot(index, DEFAULT_LAYOUT)
        const slotStyle: PlayerCardSlotStyle = {
          "--card-transform": transformForSlot(initialSlot, DEFAULT_LAYOUT),
          "--card-opacity": String(opacityForSlot(initialSlot)),
          "--card-z-index": String(initialSlot.zIndex),
          "--card-depth-opacity": String(depthOpacityForSlot(initialSlot)),
        }

        return (
          <li
            key={player.id}
            ref={(element) => {
              cardRefs.current[index] = element
            }}
            className="player-card-swap__card"
            style={slotStyle}
          >
            <div className="player-card-swap__preview">
              <img
                src={preview}
                alt={`${player.name} interface preview`}
                className="size-full bg-black object-contain"
              />
              <img
                src={preview}
                alt=""
                aria-hidden="true"
                loading="lazy"
                className="player-card-swap__depth"
              />
            </div>

            <div className="player-card-swap__footer">
              <img
                src={player.iconUrl}
                alt=""
                className="size-8 object-contain"
              />
              <span className="text-sm font-medium text-white/90">
                {player.name}
              </span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
