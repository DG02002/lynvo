import { Link as RouterLink } from "@tanstack/react-router"
import type { ComponentPropsWithRef } from "react"

import { parseSearchValues } from "~/lib/search-params"

const LINK_BASE = "https://lynvo.invalid"

export interface LinkProps extends Omit<ComponentPropsWithRef<"a">, "href"> {
  readonly to: string
  readonly replace?: boolean
  readonly preload?: "intent" | "viewport"
  readonly resetScroll?: boolean
}

export const Link = ({ to, children, resetScroll, ...props }: LinkProps) => {
  if (to.startsWith("#")) {
    return (
      <a href={to} {...props}>
        {children}
      </a>
    )
  }
  const { pathname, search, hash } = new URL(to, LINK_BASE)
  return (
    <RouterLink
      to={pathname}
      search={parseSearchValues(search)}
      hash={hash.slice(1)}
      resetScroll={resetScroll}
      {...props}
    >
      {children}
    </RouterLink>
  )
}
