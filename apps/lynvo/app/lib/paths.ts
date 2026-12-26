export const authPaths = {
  signIn: "/auth/log-in",
  signInWithAnotherDevice: "/auth/sign-in-with-another-device",
  logout: "/auth/logout",
} as const

export const sitePaths = {
  about: "/about",
  changelog: "/changelog",
  developerDocs: "/developer",
  docs: "/docs",
  helpCenter: "/help-center",
  plugins: "/plugins",
  pricing: "/pricing",
  settings: "/settings",
} as const

const isPathnameAtOrBelow = (pathname: string, root: string): boolean =>
  pathname === root || pathname.startsWith(`${root}/`)

export const isDeveloperDocsRoutePathname = (pathname: string): boolean =>
  isPathnameAtOrBelow(pathname, sitePaths.developerDocs)

export const isDocsRoutePathname = (pathname: string): boolean =>
  isPathnameAtOrBelow(pathname, sitePaths.docs) ||
  isDeveloperDocsRoutePathname(pathname)

export const isAppRoutePathname = (pathname: string): boolean =>
  isPathnameAtOrBelow(pathname, "/save") ||
  isPathnameAtOrBelow(pathname, sitePaths.settings)

export const policyPaths = {
  cookiePolicy: "/policies/cookie-policy",
  licenses: "/policies/licenses",
  privacyPolicy: "/policies/privacy-policy",
  termsOfUse: "/policies/terms-of-use",
  usagePolicy: "/policies/usage-policy",
} as const

const saveRouteSegment = "save"
const saveFolderRouteSegment = `${saveRouteSegment}/folder`

export const SAVE_FOLDER_PATH_SEARCH_PARAM = "path"

/** The gallery group view is a search-param route on /save, not a pathname
    route, so chrome decisions must read the query string. */
export const SAVE_GROUP_SEARCH_PARAM = "group"

export const hasSaveGroupSearchParam = (search: string): boolean =>
  new URLSearchParams(search).has(SAVE_GROUP_SEARCH_PARAM)

export const savePaths = {
  root: `/${saveRouteSegment}`,
  folderPrefix: `/${saveFolderRouteSegment}/`,
} as const
