import { route, layout, index } from "@react-router/dev/routes"
import type { RouteConfig } from "@react-router/dev/routes"

import { savePaths } from "./lib/paths"

export const createRoutes = (isDevelopment: boolean) =>
  [
    route("sitemap.xml", "features/site/routes/sitemap.ts"),

    // Site layout wrapping the pages
    layout("features/site/routes/_site.tsx", [
      index("features/site/routes/_site._index.tsx"),
      // One splat route covers the Library and every saved folder: client
      // navigations between them keep the same route match, so the loaded
      // snapshot is reused instead of refetching and remounting.
      route(savePaths.splatRoute, "features/links/routes/_site.save.tsx"),
      route("settings", "features/site/routes/_site.settings.tsx", [
        index("features/site/routes/_site.settings._index.ts"),
        route("general", "features/site/routes/_site.settings.general.tsx"),
        ...(isDevelopment
          ? [
              route(
                "development",
                "features/site/routes/_site.settings.development.tsx"
              ),
            ]
          : [
              route(
                "development",
                "features/site/routes/_site.settings.development-redirect.ts"
              ),
            ]),
        route("account", "features/site/routes/_site.settings.account.tsx"),
        route(
          "security/:subview?",
          "features/site/routes/_site.settings.security.tsx"
        ),
        route("plugins", "features/site/routes/_site.settings.plugins.tsx"),
        route("proxy", "features/site/routes/_site.settings.proxy.tsx"),
        route("usage", "features/site/routes/_site.settings.usage.tsx"),
        route("storage", "features/site/routes/_site.settings.storage.tsx"),
        route("player", "features/site/routes/_site.settings.player.tsx"),
      ]),
      route("about", "features/site/routes/_site.about.tsx"),
      route("help-center", "features/site/routes/_site.help-center.tsx"),
      route("docs/markdown/*", "features/site/routes/_site.docs-markdown.ts"),
      route("docs/*", "features/site/routes/_site.docs.tsx"),
      route(
        "developer/markdown/*",
        "features/site/routes/_site.developer-markdown.ts"
      ),
      route("developer/*", "features/site/routes/_site.developer.tsx"),
      route("changelog/:slug?", "features/site/routes/_site.changelog.tsx"),
      route("plugins", "features/site/routes/_site.plugins.tsx"),
      route("pricing", "features/site/routes/_site.pricing.tsx"),
      route(
        "policies/cookie-policy",
        "features/site/routes/_site.policies.cookie-policy.tsx"
      ),
      route(
        "policies/licenses",
        "features/site/routes/_site.policies.licenses.tsx"
      ),
      route(
        "policies/privacy-policy",
        "features/site/routes/_site.policies.privacy-policy.tsx"
      ),
      route(
        "policies/terms-of-use",
        "features/site/routes/_site.policies.terms-of-use.tsx"
      ),
      route(
        "policies/usage-policy",
        "features/site/routes/_site.policies.usage-policy.tsx"
      ),
      route("*", "features/site/routes/_site.not-found.tsx"),
    ]),

    layout("features/auth/routes/_auth.tsx", [
      layout("features/auth/routes/_auth.guest.tsx", [
        route("auth/log-in", "features/auth/routes/_auth.log-in.tsx"),
        route(
          "auth/sign-in-with-another-device",
          "features/auth/routes/_auth.sign-in-with-another-device.tsx"
        ),
      ]),
      route("auth/device", "features/auth/routes/_auth.device.tsx"),
      route("auth/logout", "features/auth/routes/_auth.logout.tsx"),
    ]),

    // Devtools Configuration
    route(
      ".well-known/appspecific/com.chrome.devtools.json",
      "features/site/routes/well-known.devtools.ts"
    ),
  ] satisfies RouteConfig

export default createRoutes(import.meta.env.DEV)
