import {
  HomeChangelogSection,
  HomeClosingSection,
  HomePricingSection,
} from "~/features/site/home/home-closing-sections"
import { HomeFaqSection } from "~/features/site/home/home-faq-section"
import { HomeHero } from "~/features/site/home/home-hero"
import { HomeIntroSection } from "~/features/site/home/home-intro-section"
import { HomeLibrarySection } from "~/features/site/home/home-library-section"
import {
  HomeOpenSection,
  HomePluginsSection,
  HomeSourcesSection,
} from "~/features/site/home/home-sections"
import { HomeViewsSection } from "~/features/site/home/home-views-section"

import type { Route } from "./+types/_site._index"

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Lynvo | Save links. Open them in Android players." },
    {
      name: "description",
      content:
        "Use Lynvo in any browser to save links to your Library and open them in Just (Video) Player, VLC for Android, mpv, or MX Player on Android TV, Android phones, and Android tablets.",
    },
  ]
}

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
      <HomeHero />
      <HomeIntroSection />
      <HomeLibrarySection />
      <HomeViewsSection />
      <HomeOpenSection />
      <HomeSourcesSection />
      <HomePluginsSection />
      <HomeChangelogSection />
      <HomePricingSection />
      <HomeFaqSection />
      <HomeClosingSection />
    </div>
  )
}
