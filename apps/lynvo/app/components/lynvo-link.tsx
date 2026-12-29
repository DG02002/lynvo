import { Link } from "~/components/app-link"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

type LynvoLinkProps = {
  className?: string
}

export function LynvoLink({ className }: LynvoLinkProps) {
  return (
    <Link
      data-nav-skip={useIsTvBroAndroidTv() ? true : undefined}
      to="/"
      aria-label="Lynvo home"
      className={
        className ??
        "text-lg font-medium text-foreground no-underline hover:text-foreground hover:no-underline focus-visible:no-underline"
      }
    >
      Lynvo
    </Link>
  )
}
