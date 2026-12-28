import { Suspense } from "react"

import { lazySection } from "~/components/lazy-section"
import { HomeHero } from "~/features/site/home/home-hero"

import "../home/home.css"

const loadClosingSections = () =>
  import("~/features/site/home/home-closing-sections")
const loadMiddleSections = () => import("~/features/site/home/home-sections")

const SECTIONS = [
  {
    key: "intro",
    Section: lazySection(async () => {
      const module = await import("~/features/site/home/home-intro-section")
      return module.HomeIntroSection
    }),
  },
  {
    key: "library",
    Section: lazySection(async () => {
      const module = await import("~/features/site/home/home-library-section")
      return module.HomeLibrarySection
    }),
  },
  {
    key: "views",
    Section: lazySection(async () => {
      const module = await import("~/features/site/home/home-views-section")
      return module.HomeViewsSection
    }),
  },
  {
    key: "open",
    Section: lazySection(
      async () => (await loadMiddleSections()).HomeOpenSection
    ),
  },
  {
    key: "sources",
    Section: lazySection(
      async () => (await loadMiddleSections()).HomeSourcesSection
    ),
  },
  {
    key: "plugins",
    Section: lazySection(
      async () => (await loadMiddleSections()).HomePluginsSection
    ),
  },
  {
    key: "changelog",
    Section: lazySection(
      async () => (await loadClosingSections()).HomeChangelogSection
    ),
  },
  {
    key: "pricing",
    Section: lazySection(
      async () => (await loadClosingSections()).HomePricingSection
    ),
  },
  {
    key: "faq",
    Section: lazySection(async () => {
      const module = await import("~/features/site/home/home-faq-section")
      return module.HomeFaqSection
    }),
  },
  {
    key: "closing",
    Section: lazySection(
      async () => (await loadClosingSections()).HomeClosingSection
    ),
  },
] as const

export const HomePage = () => (
  <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
    <HomeHero />
    {SECTIONS.map(({ key, Section }) => (
      <Suspense key={key}>
        <Section />
      </Suspense>
    ))}
  </div>
)
