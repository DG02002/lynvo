import type { CSSProperties } from "react"

import { cn } from "~/lib/utils"

import type { ChangelogChart } from "../content/changelog-entries"
import screenshotFrameSpec from "../home/screenshot-frame-spec.json"
import palettes from "../home/screenshot-palettes.json"

const AURORA_COLORS: CSSProperties & Record<`--aurora-${string}`, string> = {
  "--aurora-canvas": screenshotFrameSpec.frame.color,
  "--aurora-base": palettes["aurora-017"].baseStart,
  "--aurora-teal": palettes["aurora-017"].lowerLeft,
  "--aurora-blue": palettes["aurora-017"].upperRight,
  "--aurora-green": palettes["aurora-061"].upperRight,
  "--aurora-cyan": palettes["aurora-036"].upperRight,
  "--aurora-violet": palettes["aurora-036"].lowerLeft,
}

const CURTAIN_CLASSES = [
  "-top-1/4 right-0 h-full w-1/4 rotate-12 via-(--aurora-green)",
  "-top-1/3 right-1/4 h-full w-1/5 rotate-20 via-(--aurora-violet)",
  "-top-1/4 right-1/2 h-3/4 w-1/6 rotate-30 via-(--aurora-blue)",
  "-bottom-1/3 -left-1/12 h-3/4 w-2/5 rotate-45 via-(--aurora-violet)",
  "-bottom-1/4 -left-1/6 h-1/2 w-1/3 rotate-45 via-(--aurora-teal)",
]

const amountFormat = new Intl.NumberFormat("en-US")

const ChartColumn = ({
  label,
  before,
  now,
  unit,
}: ChangelogChart["rows"][number]) => {
  const share: CSSProperties & { "--share": string } = {
    "--share": `${(now / before) * 100}%`,
  }
  return (
    <li>
      <div className="relative h-44 overflow-hidden rounded-t-md border border-b-0 border-mark-white/25 bg-mark-white/10 sm:h-64">
        <div
          className="changelog-aurora-beam absolute inset-x-0 bottom-0 h-(--share) bg-linear-to-b from-(--aurora-cyan) via-(--aurora-green) via-40% to-(--aurora-violet)"
          style={share}
        />
        <p className="relative px-3 pt-3 text-3xl font-semibold tracking-heading sm:text-4xl">
          {Math.round((1 - now / before) * 100)}%
          <span className="block text-sm font-normal tracking-normal">
            less
          </span>
        </p>
      </div>
      <p className="mt-3 text-sm text-mark-white/80">{label}</p>
      <p className="text-lg font-semibold">
        {amountFormat.format(now)} {unit}
      </p>
      <p className="text-sm text-mark-white/80">
        was {amountFormat.format(before)} {unit}
      </p>
    </li>
  )
}

export const ChangelogChartView = ({
  chart: { headline, rows, note },
  className,
}: {
  readonly chart: ChangelogChart
  readonly className?: string
}) => (
  <figure className={cn("not-typeset", className)}>
    <div
      className="relative isolate overflow-hidden rounded-md bg-linear-to-br from-(--aurora-canvas) to-(--aurora-base) px-5 py-8 text-mark-white sm:px-10 sm:py-12"
      style={AURORA_COLORS}
    >
      {CURTAIN_CLASSES.map((curtainClassName) => (
        <div
          key={curtainClassName}
          aria-hidden
          className={cn(
            "changelog-aurora absolute -z-1 bg-linear-to-b from-transparent to-transparent opacity-80 blur-2xl sm:blur-3xl",
            curtainClassName
          )}
        />
      ))}
      <p>
        <span className="block text-8xl font-semibold tracking-heading sm:text-9xl">
          {headline.value}
        </span>
        <span className="mt-3 block max-w-md text-xl font-medium text-balance sm:text-2xl">
          {headline.label}
        </span>
        <span className="mt-1 block text-mark-white/80">{headline.before}</span>
      </p>
      <ul className="mt-10 grid list-none grid-cols-2 gap-x-3 gap-y-8 pl-0 sm:mt-14 sm:grid-cols-4 sm:gap-x-4">
        {rows.map((row) => (
          <ChartColumn key={row.label} {...row} />
        ))}
      </ul>
    </div>
    <figcaption className="mt-3 text-sm text-muted-foreground">
      {note}
    </figcaption>
  </figure>
)
