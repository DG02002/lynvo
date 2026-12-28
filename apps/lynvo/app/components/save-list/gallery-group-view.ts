import { lazyRouteComponent } from "@tanstack/react-router"

export const GalleryGroupBrowser = lazyRouteComponent(
  () => import("./gallery-group-browser"),
  "GalleryGroupBrowser"
)
