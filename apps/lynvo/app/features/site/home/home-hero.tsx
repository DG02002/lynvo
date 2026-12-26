import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { cn } from "~/lib/utils"

import { HomeScreenshotPicture } from "./home-screenshot-frame"
import { HOME_SECTION_PB_CLASS } from "./home-section-classes"

// The framed hero capture is 2940 x 1792: the 1470 x 836 viewport at 2x, with
// the postprocess backdrop and frame baked in (see frameScreenshot in
// scripts/frame-screenshot.mjs). Re-check after capturing.
const HERO_APP_IMAGE_HEIGHT = 1792
const HERO_PHONE_IMAGE_HEIGHT = 1594
const HERO_ALT = "Lynvo in a browser window showing the Library in Gallery view"

export const HomeHero = () => (
  <section
    className={cn(
      "relative flex w-full flex-col gap-12 overflow-x-clip bg-background pt-10 md:pt-32 lg:pt-36",
      HOME_SECTION_PB_CLASS
    )}
  >
    <div className={cn(PAGE_GUTTER_CLASS, "relative z-10 w-full")}>
      <div className="flex max-w-4xl flex-col gap-4">
        <h1 className="t-stagger-line t-stagger-line--2 mt-8 text-balance text-5xl font-normal md:text-7xl lg:text-display">
          Save it here. Open it in an Android player.
        </h1>
        <p className="t-stagger-line t-stagger-line--3 mt-2 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl">
          Use Lynvo in any browser to save supported links to your Library. Then
          open them in an Android player on Android TV, an Android phone, or an
          Android tablet.
        </p>
      </div>
    </div>

    <HomeScreenshotPicture
      name="home-hero-app"
      theme="light"
      alt={HERO_ALT}
      desktopHeight={HERO_APP_IMAGE_HEIGHT}
      phoneHeight={HERO_PHONE_IMAGE_HEIGHT}
      desktopSizes="100vw"
      phoneSizes="100vw"
      loading="eager"
      fetchPriority="high"
    />
    <HomeScreenshotPicture
      name="home-hero-app"
      theme="dark"
      alt={HERO_ALT}
      desktopHeight={HERO_APP_IMAGE_HEIGHT}
      phoneHeight={HERO_PHONE_IMAGE_HEIGHT}
      desktopSizes="100vw"
      phoneSizes="100vw"
      loading="eager"
      fetchPriority="high"
    />
  </section>
)
