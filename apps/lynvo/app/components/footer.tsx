import { useId } from "react"
import { Link, useLocation } from "react-router"

import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { policyPaths, savePaths, sitePaths } from "~/lib/paths"
import { useViewTransition } from "~/lib/use-client-profile"
import { cn } from "~/lib/utils"

interface FooterLink {
  label: string
  to: string
}

const footerColumns: ReadonlyArray<{
  heading: string
  links: ReadonlyArray<FooterLink>
}> = [
  {
    heading: "Product",
    links: [
      { label: "Save", to: savePaths.root },
      { label: "Plugins", to: sitePaths.plugins },
      { label: "Pricing", to: sitePaths.pricing },
      { label: "Changelog", to: sitePaths.changelog },
    ],
  },
  {
    heading: "Docs",
    links: [
      { label: "Docs home", to: sitePaths.docs },
      { label: "Start guide", to: "/docs/start-guide" },
      { label: "Saving links", to: "/docs/saving-links" },
      { label: "Library views", to: "/docs/library-views" },
      { label: "Opening links", to: "/docs/opening-links" },
      { label: "Android TV", to: "/docs/android-tv" },
      { label: "Remote Play", to: "/docs/remote-play" },
      { label: "Plugins", to: "/docs/plugins" },
    ],
  },
  {
    heading: "Developers",
    links: [
      { label: "Developer docs", to: sitePaths.developerDocs },
      {
        label: "Create a Plugin Server",
        to: "/developer/create-plugin-server",
      },
      { label: "Connect a Plugin Server", to: "/developer/connect" },
    ],
  },
  {
    heading: "Company",
    links: [
      { label: "About", to: sitePaths.about },
      { label: "Help center", to: sitePaths.helpCenter },
    ],
  },
  {
    heading: "Terms and policies",
    links: [
      { label: "Terms of use", to: policyPaths.termsOfUse },
      { label: "Privacy policy", to: policyPaths.privacyPolicy },
      { label: "Cookie policy", to: policyPaths.cookiePolicy },
      { label: "Usage policy", to: policyPaths.usagePolicy },
      { label: "Open-source licenses", to: policyPaths.licenses },
    ],
  },
]

const footerLinkClassName =
  "rounded-sm text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

const FooterLinkGroup = ({
  heading,
  links,
}: {
  heading: string
  links: ReadonlyArray<FooterLink>
}) => {
  const viewTransition = useViewTransition()
  const headingId = useId()

  return (
    <nav
      aria-labelledby={headingId}
      className="flex flex-col items-start gap-5"
    >
      <h2 id={headingId} className="text-sm font-medium text-foreground">
        {heading}
      </h2>
      <ul className="flex flex-col items-start gap-3">
        {links.map((link) => (
          <li key={link.to}>
            <Link
              to={link.to}
              prefetch="intent"
              viewTransition={viewTransition}
              className={footerLinkClassName}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function Footer() {
  const { pathname } = useLocation()
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/"
  const showLinkGroups = !(
    normalizedPathname === "/save" ||
    normalizedPathname === "/settings" ||
    normalizedPathname.startsWith("/settings/")
  )

  return (
    <footer data-site-footer className="bg-background">
      {showLinkGroups && (
        <div className={cn(PAGE_GUTTER_CLASS, "w-full")}>
          <div className="grid grid-cols-2 gap-x-8 gap-y-12 pt-16 sm:grid-cols-3 md:pt-20 lg:grid-cols-5">
            {footerColumns.map((column) => (
              <FooterLinkGroup
                key={column.heading}
                heading={column.heading}
                links={column.links}
              />
            ))}
          </div>
        </div>
      )}

      <div
        className={cn(
          PAGE_GUTTER_CLASS,
          "w-full pt-5 pb-10 md:pb-12",
          showLinkGroups ? "mt-16 md:mt-20" : "mt-8 md:mt-12"
        )}
      >
        <p className="text-center text-sm text-muted-foreground">
          Lynvo © 2026
        </p>
      </div>
    </footer>
  )
}
