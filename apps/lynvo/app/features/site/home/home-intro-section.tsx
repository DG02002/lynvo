import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"

import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { PLAYER_DEFINITIONS } from "~/lib/player-utils"
import type { PlayerId } from "~/lib/player-utils"
import { cn } from "~/lib/utils"

import { HOME_SECTION_PY_CLASS } from "./home-section-classes"

const INTRO_STATEMENT_LEAD = "A link library, not a catalogue."
const INTRO_STATEMENT_REST =
  "Lynvo keeps the links you choose, finds the Playable links inside them, and hands each one to the Android player you already use."

// Columns reveal left to right, 100ms apart, through Tailwind's delay scale.
const REVEAL_DELAY_CLASSES = [
  "motion-safe:delay-0",
  "motion-safe:delay-100",
  "motion-safe:delay-200",
] as const

// Inline SVG on a 320 by 160 grid. Strokes are 1.5px and use currentColor, so
// each illustration takes its tone from the text color set on its root.
const LinksIllustration = () => (
  <svg
    viewBox="0 0 320 160"
    className="h-40 w-full text-foreground"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <rect x="16" y="22" width="152" height="32" rx="16" />
    <rect x="30" y="34" width="11" height="8" rx="4" />
    <rect x="37" y="34" width="11" height="8" rx="4" />
    <path
      d="M58 38H136"
      strokeDasharray="0.1 5"
      className="text-muted-foreground"
    />
    <g className="text-muted-foreground">
      <path d="M92 54C92 60 118 66 196 66" />
      <path d="M92 54C92 74 118 94 196 94" />
      <path d="M92 54C92 84 118 122 196 122" />
    </g>
    {[66, 94, 122].map((rowCenterY) => (
      <g key={rowCenterY}>
        <rect x="196" y={rowCenterY - 12} width="108" height="24" rx="8" />
        <path
          d={`M206 ${rowCenterY - 4}L213 ${rowCenterY}L206 ${rowCenterY + 4}Z`}
          fill="currentColor"
          stroke="none"
        />
        <path d={`M224 ${rowCenterY}H282`} className="text-muted-foreground" />
      </g>
    ))}
  </svg>
)

// Each card is drawn in its own rotated group around a shared pivot, so the
// four cards fan out from one point. Angles are in degrees, clockwise.
const PLAYER_FAN: ReadonlyArray<{ playerId: PlayerId; angle: number }> = [
  { playerId: "mpv", angle: -24 },
  { playerId: "mx", angle: 24 },
  { playerId: "just", angle: -8 },
  { playerId: "vlc", angle: 8 },
]

const PlayerIllustration = () => (
  <svg
    viewBox="0 0 320 160"
    className="h-40 w-full text-muted-foreground"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {PLAYER_FAN.map(({ playerId, angle }) => {
      const player = PLAYER_DEFINITIONS.find(
        (definition) => definition.id === playerId
      )
      if (!player) {
        return null
      }
      return (
        <g key={playerId} transform={`rotate(${angle} 160 250)`}>
          <rect
            x="130"
            y="50"
            width="60"
            height="60"
            rx="14"
            className="fill-background"
          />
          <image href={player.iconUrl} x="144" y="64" width="32" height="32" />
        </g>
      )
    })}
  </svg>
)

// A phone sends a link to a TV that has Lynvo open. The phone and the dotted
// handoff arc are muted, so the TV carries the foreground.
const RemotePlayIllustration = () => (
  <svg
    viewBox="0 0 320 160"
    className="h-40 w-full text-foreground"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <g className="text-muted-foreground">
      <rect x="40" y="26" width="56" height="108" rx="10" />
      <path d="M60 38H76" />
      <path d="M58 122H78" />
    </g>
    <rect x="188" y="44" width="108" height="66" rx="8" />
    <path d="M240 70L254 77L240 84Z" fill="currentColor" stroke="none" />
    <path d="M228 110L222 124M256 110L262 124" />
    <path d="M212 124H272" />
    <path
      d="M104 58C130 28 160 30 180 56"
      strokeDasharray="3 5"
      className="text-muted-foreground"
    />
    <path
      transform="translate(181 57) rotate(52)"
      d="M0 0L-8 -4.5L-8 4.5Z"
      fill="currentColor"
      stroke="none"
      className="text-muted-foreground"
    />
  </svg>
)

const INTRO_COLUMNS: ReadonlyArray<{
  title: string
  description: string
  Illustration: () => ReactNode
}> = [
  {
    title: "Links",
    description:
      "Paste a supported link. Lynvo can save all of its links or let you choose.",
    Illustration: LinksIllustration,
  },
  {
    title: "Player",
    description:
      "Choose a default player for each kind of link, and change it for one open.",
    Illustration: PlayerIllustration,
  },
  {
    title: "Remote Play",
    description: "Send a link from your phone to a TV that has Lynvo open.",
    Illustration: RemotePlayIllustration,
  },
]

// The hidden state is set only after mount, and only when the columns are below
// the fold. Server render and hydration leave data-reveal unset, so content is
// visible before any script runs.
const useReveal = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  const [revealState, setRevealState] = useState<
    "pending" | "shown" | undefined
  >(undefined)

  useEffect(() => {
    const element = containerRef.current
    // Reduced motion never gets the hidden state (see the motion-safe classes),
    // so there is nothing to wait for.
    if (
      element === null ||
      globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealState("shown")
          observer.disconnect()
        } else {
          setRevealState("pending")
        }
      },
      { threshold: 0.2 }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return { containerRef, revealState }
}

export const HomeIntroSection = () => {
  const { containerRef, revealState } = useReveal()

  return (
    <section
      className={cn(
        PAGE_GUTTER_CLASS,
        HOME_SECTION_PY_CLASS,
        "flex w-full flex-col gap-16"
      )}
    >
      <p className="max-w-[56rem] text-balance text-3xl leading-tight font-normal tracking-tight md:text-4xl lg:text-5xl">
        <span className="text-foreground">{INTRO_STATEMENT_LEAD}</span>{" "}
        <span className="text-muted-foreground">{INTRO_STATEMENT_REST}</span>
      </p>
      <div
        ref={containerRef}
        data-reveal={revealState}
        className="group grid gap-12 md:grid-cols-3 md:gap-8"
      >
        {INTRO_COLUMNS.map(({ title, description, Illustration }, index) => (
          <div
            key={title}
            className={cn(
              "flex flex-col gap-5 motion-safe:transition motion-safe:duration-500 motion-safe:ease-out-strong motion-reduce:transition-none motion-safe:group-data-[reveal=pending]:translate-y-3 motion-safe:group-data-[reveal=pending]:opacity-0",
              REVEAL_DELAY_CLASSES[index]
            )}
          >
            <div className="flex h-48 items-center justify-center rounded-2xl bg-muted/60 px-6 md:h-56">
              <Illustration />
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-normal text-foreground">{title}</h3>
              <p className="text-base leading-relaxed text-muted-foreground">
                {description}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
