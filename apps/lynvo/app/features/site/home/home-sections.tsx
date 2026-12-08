import { Link } from "react-router"

import { PluginIcon } from "~/components/plugin-icon"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { cn } from "~/lib/utils"

import { PlayerCardSwap } from "./player-card-swap"
import { PlayerEdgeCarousel } from "./player-edge-carousel"

const FOCUS_RING_CLASS =
  "rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"

// The vertical rhythm for home content sections. Each section pads both
// edges with it, so the gap between two sections is the bottom padding of the
// upper one plus the top padding of the lower one. The hero is the exception:
// its top clears the fixed header, so it takes only the bottom half.
export const HOME_SECTION_PB_CLASS = "pb-16 md:pb-24"
export const HOME_SECTION_PY_CLASS = cn("pt-16 md:pt-24", HOME_SECTION_PB_CLASS)

// Two columns from lg: the intro and Plugins visual on the left, the feature
// list on the right. Below lg the columns stack in DOM order.
const SECTION_CONTAINER_CLASS = cn(
  PAGE_GUTTER_CLASS,
  "flex w-full flex-col gap-16 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start lg:gap-16"
)

const HOMEPAGE_IMAGE_RESPONSIVE_WIDTHS = [480, 640, 960] as const

// Pixel sizes of the cropped captures in public/images/homepage. The capture
// script only writes responsive widths smaller than the source, so the srcset
// is derived from these sizes.
const HOMEPAGE_IMAGE_SIZES = {
  "sources-proxy-key": { width: 896, height: 1020 },
  // Corrected after capture.
  "sources-plugins": { width: 992, height: 1148 },
  "sources-usage": { width: 992, height: 1292 },
} as const

type HomepageImageName = keyof typeof HOMEPAGE_IMAGE_SIZES

const getHomepageImageSrcSet = (fileName: string, sourceWidth: number) =>
  [
    ...HOMEPAGE_IMAGE_RESPONSIVE_WIDTHS.filter(
      (width) => width < sourceWidth
    ).map((width) => `/images/homepage/${fileName}-${width}.webp ${width}w`),
    `/images/homepage/${fileName}.webp ${sourceWidth}w`,
  ].join(", ")

// Both themes stay in the DOM; app.css hides the inactive one under `.dark`,
// so the light/dark choice never reaches React.
const HomeThemeImage = ({
  imageName,
  alt,
  sizes,
  className,
}: {
  imageName: HomepageImageName
  alt: string
  sizes: string
  className?: string
}) => {
  const { width, height } = HOMEPAGE_IMAGE_SIZES[imageName]
  return (
    <>
      <img
        src={`/images/homepage/${imageName}.webp`}
        srcSet={getHomepageImageSrcSet(imageName, width)}
        sizes={sizes}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        className={cn("home-theme-image--light", className)}
      />
      <img
        src={`/images/homepage/${imageName}-dark.webp`}
        srcSet={getHomepageImageSrcSet(`${imageName}-dark`, width)}
        sizes={sizes}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        className={cn("home-theme-image--dark", className)}
      />
    </>
  )
}

const LearnMoreLink = ({ to, label }: { to: string; label: string }) => (
  <Link
    prefetch="intent"
    to={to}
    className={cn(
      "inline-flex min-h-11 w-fit items-center text-base text-foreground underline-offset-4 hover:underline",
      FOCUS_RING_CLASS
    )}
  >
    {label}
  </Link>
)

const SectionIntro = ({
  title,
  description,
  learnMoreTo,
  learnMoreLabel,
}: {
  title: string
  description: string
  learnMoreTo?: string
  learnMoreLabel?: string
}) => (
  <div className="flex max-w-3xl flex-col gap-5">
    <h2 className="text-balance text-3xl font-normal text-foreground sm:text-4xl md:text-5xl lg:text-6xl">
      {title}
    </h2>
    <p className="max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl">
      {description}
    </p>
    {learnMoreTo && learnMoreLabel ? (
      <LearnMoreLink to={learnMoreTo} label={learnMoreLabel} />
    ) : null}
  </div>
)

export const HomeOpenSection = () => (
  <section
    className={cn("overflow-hidden bg-background", HOME_SECTION_PY_CLASS)}
  >
    <div className="player-showcase">
      <div className="player-showcase__copy">
        <h2 className="text-balance text-3xl font-normal text-foreground sm:text-4xl md:text-5xl lg:text-6xl">
          Open links in one of four Android players.
        </h2>
        <p className="mt-6 max-w-md text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl">
          Lynvo sends each Playable link to the external Android player you
          choose: Just (Video) Player, VLC for Android, mpv, or MX Player.
        </p>
        <div className="mt-8">
          <LearnMoreLink
            to="/docs/opening-links"
            label="Learn more about opening links →"
          />
        </div>
      </div>

      <div className="player-showcase__visual">
        <PlayerCardSwap />
      </div>
    </div>

    <div className="mt-12 md:mt-16 lg:hidden">
      <PlayerEdgeCarousel />
    </div>
  </section>
)

const SOURCE_FEATURES = [
  {
    id: "proxy-keys",
    title: "Proxy keys",
    description:
      "Use your own Scrape.do key with Custom Plugin Servers that support Scrape.do.",
    linkLabel: "Learn about proxy keys →",
    linkTo: "/docs/proxy-keys",
    imageName: "sources-proxy-key",
    imageAlt: "Proxy key settings in Lynvo",
  },
  {
    id: "usage",
    title: "Usage",
    description:
      "See how much of your monthly Plugin Server allowance you have used.",
    linkLabel: "Learn about usage →",
    linkTo: "/docs/usage",
    imageName: "sources-usage",
    imageAlt: "Plugin Server usage in Lynvo",
  },
] as const

export const HomeSourcesSection = () => (
  <section className={cn("bg-background", HOME_SECTION_PY_CLASS)}>
    <div className={SECTION_CONTAINER_CLASS}>
      <div className="flex flex-col gap-12">
        <SectionIntro
          title="Open links from Sources."
          description="Plugins read supported Source pages and return Playable links. Use Lynvo Plugins, or connect a Custom Plugin Server."
          learnMoreTo="/docs/plugins"
          learnMoreLabel="Learn more about Plugins →"
        />

        <div className="home-sources-visual max-h-[33rem] overflow-hidden rounded-xl border border-border bg-background p-5 sm:p-6">
          <HomeThemeImage
            imageName="sources-plugins"
            alt="Settings > Plugins showing Lynvo Plugins and Custom Plugin Servers"
            sizes="(min-width: 1024px) 448px, 90vw"
            className="mx-auto h-auto w-full max-w-md"
          />
        </div>
      </div>

      <div className="flex flex-col gap-6">
        <ul className="flex flex-col gap-20 lg:gap-12">
          {SOURCE_FEATURES.map((feature) => (
            <li key={feature.id} className="flex flex-col gap-6">
              <div className="flex flex-col items-start gap-4">
                <h3 className="text-xl font-normal text-foreground">
                  {feature.title}
                </h3>
                <p className="text-pretty text-lg leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
                <Link
                  prefetch="intent"
                  to={feature.linkTo}
                  className={cn(
                    "inline-flex min-h-11 w-fit items-center text-base text-foreground underline-offset-4 hover:underline",
                    FOCUS_RING_CLASS
                  )}
                >
                  {feature.linkLabel}
                </Link>
              </div>
              <div className="home-sources-visual max-h-[22rem] overflow-hidden rounded-xl border border-border bg-background p-5 sm:p-6 lg:max-h-[15rem]">
                <HomeThemeImage
                  imageName={feature.imageName}
                  alt={feature.imageAlt}
                  sizes="(min-width: 1024px) 448px, 90vw"
                  className="mx-auto h-auto w-full max-w-md"
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  </section>
)

// Mirrors the active entries of LYNVO_PLUGIN_CATALOG. The app bundle cannot
// import the Plugin Server, so tests/home-plugin-showcase.test.ts fails when
// these ids, names, or logo paths drift from the catalog.
export const HOME_PLUGIN_SHOWCASE = [
  {
    id: "bhadoo-google-drive-index",
    displayName: "Bhadoo’s Google Drive Index",
    summary: "Folders and files from a Bhadoo Google Drive Index.",
    iconPath: "/lynvo-plugin-server-assets/icons/sources/bhadoo-cloud.svg",
  },
  {
    id: "google-drive-public-files",
    displayName: "Google Drive Public Folders & Files",
    summary:
      "Google Drive files and folders that anyone with the link can open.",
    iconPath:
      "/lynvo-plugin-server-assets/icons/sources/google-drive-public-files.webp",
  },
  {
    id: "direct-media",
    displayName: "Direct Media",
    summary: "Direct links to audio and video files.",
    iconPath: "/lynvo-plugin-server-assets/icons/sources/direct-media.webp",
  },
  {
    id: "onedrive-index",
    displayName: "Spencerwooo’s OneDrive Vercel Index",
    summary: "Folders and files from a OneDrive Vercel Index.",
    iconPath: "/lynvo-plugin-server-assets/icons/sources/onedrive-index.webp",
  },
] as const

export const HomePluginsSection = () => (
  <section className={cn("bg-background", HOME_SECTION_PY_CLASS)}>
    <div className={cn(PAGE_GUTTER_CLASS, "flex w-full flex-col gap-12")}>
      <SectionIntro
        title="Plugins for the Sources you use."
        description="Lynvo runs these Plugins for you. Paste a link to start; index sites need a Plugin Domain first."
        learnMoreTo="/docs/plugins#configure-a-plugin-domain"
        learnMoreLabel="Set up a Plugin Domain →"
      />

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {HOME_PLUGIN_SHOWCASE.map((plugin) => (
          <li
            key={plugin.id}
            className="flex flex-col gap-4 rounded-2xl bg-muted/60 p-6"
          >
            <PluginIcon iconUrl={plugin.iconPath} className="size-12" />
            <div className="flex flex-col gap-2">
              <h3 className="text-base font-medium text-foreground">
                {plugin.displayName}
              </h3>
              <p className="text-sm text-muted-foreground">{plugin.summary}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  </section>
)
