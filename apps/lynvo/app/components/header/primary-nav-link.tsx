import { Link } from "~/components/app-link"
import { getLinkPreload } from "~/lib/prefers-less-data"

const PRIMARY_NAV_LINK_CLASS =
  "group/button inline-flex shrink-0 items-center justify-center rounded-4xl border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px bg-primary text-primary-foreground hover:bg-primary/80 h-9 gap-1.5 px-4"

export const PrimaryNavLink = ({
  to,
  children,
}: {
  readonly to: string
  readonly children: string
}) => (
  <Link
    data-primary-nav-link
    to={to}
    preload={getLinkPreload()}
    className={PRIMARY_NAV_LINK_CLASS}
  >
    {children}
  </Link>
)
